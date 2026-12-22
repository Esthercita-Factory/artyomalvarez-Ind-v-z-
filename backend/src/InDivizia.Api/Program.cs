using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using InDivizia.Api.Health;
using InDivizia.Api.Middleware;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Application.Services;
using InDivizia.Infrastructure;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi;

var builder = WebApplication.CreateBuilder(args);

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = 1_000_000;
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    foreach (var value in builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [])
    {
        if (!IPAddress.TryParse(value, out var address))
        {
            throw new InvalidOperationException(
                $"ForwardedHeaders:KnownProxies contiene una IP inválida: '{value}'.");
        }

        options.KnownProxies.Add(address);
    }

    if (builder.Configuration.GetValue("ForwardedHeaders:TrustPrivateNetworks", false))
    {
        // En Render el balanceador interno usa direcciones privadas dinámicas; junto con ForwardLimit = 1
        // solo se acepta el último salto agregado por el proxy interno confiable.
        options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse("10.0.0.0/8"));
        options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse("172.16.0.0/12"));
        options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse("192.168.0.0/16"));
        options.KnownIPNetworks.Add(System.Net.IPNetwork.Parse("fc00::/7"));
    }
});

builder.Services.AddHsts(options =>
{
    options.MaxAge = TimeSpan.FromDays(365);
    options.IncludeSubDomains = true;
});

builder.Services.AddExceptionHandler<ProblemDetailsExceptionHandler>();
builder.Services.AddProblemDetails();

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter());
    })
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var detail = context.ModelState.Values
                .SelectMany(v => v.Errors)
                .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Dato inválido." : e.ErrorMessage)
                .FirstOrDefault() ?? "La solicitud contiene errores de validación.";

            var problem = new ValidationProblemDetails(context.ModelState)
            {
                Status = StatusCodes.Status400BadRequest,
                Title = ReasonPhrases.GetReasonPhrase(StatusCodes.Status400BadRequest),
                Detail = detail,
                Instance = context.HttpContext.Request.Path,
            };
            problem.Extensions["code"] = ErrorCodes.ModelValidation;

            return new BadRequestObjectResult(problem)
            {
                ContentTypes = { "application/problem+json" },
            };
        };
    });

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "InDivizia API",
        Version = "v1",
        Description = "API independiente de InDivizia para aplicaciones móviles (Android/iOS) y web.",
    });

    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Name = "Authorization",
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        In = ParameterLocation.Header,
        Description = "Token JWT emitido por Supabase Auth (Authorization: Bearer <token>).",
    });

    options.AddSecurityDefinition("EventToken", new OpenApiSecurityScheme
    {
        Name = "X-Event-Token",
        Type = SecuritySchemeType.ApiKey,
        In = ParameterLocation.Header,
        Description = "Token de lectura o edición compartido de la vaca (X-Event-Token).",
    });
});

var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>();
if (origins is not { Length: > 0 })
{
    origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>();
}

if (origins is { Length: > 0 })
{
    builder.Services.AddCors(options =>
    {
        options.AddDefaultPolicy(policy =>
        {
            policy.WithOrigins(origins)
                .AllowAnyHeader()
                .AllowAnyMethod();
        });
    });
}

var supabaseUrl = builder.Configuration["Supabase:Url"]?.Trim().TrimEnd('/');
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        if (!string.IsNullOrWhiteSpace(supabaseUrl))
        {
            var issuer = $"{supabaseUrl}/auth/v1";
            options.Authority = issuer;
            options.MetadataAddress = $"{issuer}/.well-known/openid-configuration";
            options.RequireHttpsMetadata = supabaseUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase);
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidIssuer = issuer,
                ValidateAudience = true,
                ValidAudience = "authenticated",
                ValidateLifetime = true,
                NameClaimType = "sub",
            };
        }

        options.Events = new JwtBearerEvents
        {
            OnChallenge = async context =>
            {
                context.HandleResponse();
                var problem = new ProblemDetails
                {
                    Status = StatusCodes.Status401Unauthorized,
                    Title = ReasonPhrases.GetReasonPhrase(StatusCodes.Status401Unauthorized),
                    Detail = "Se requiere un token Bearer válido de Supabase Auth.",
                    Instance = context.Request.Path,
                };
                problem.Extensions["code"] = ErrorCodes.UnauthorizedUser;

                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                context.Response.ContentType = "application/problem+json";
                await context.Response.WriteAsJsonAsync(problem);
            },
        };
    });

builder.Services.AddAuthorization();

builder.Services.AddRateLimiter(_ => { });
builder.Services.AddOptions<RateLimiterOptions>()
    .Configure<IConfiguration>((options, config) =>
    {
        int createPermitLimit = config.GetValue("RateLimiting:CreatePermitLimit", 15);
        int writePermitLimit = config.GetValue("RateLimiting:WritePermitLimit", 60);
        int readPermitLimit = config.GetValue("RateLimiting:ReadPermitLimit", 120);
        int windowMinutes = config.GetValue("RateLimiting:WriteWindowMinutes", 1);

        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        options.OnRejected = async (context, cancellationToken) =>
        {
            var logger = context.HttpContext.RequestServices
                .GetRequiredService<ILoggerFactory>()
                .CreateLogger("InDivizia.Security.RateLimit");
            var clientIp = context.HttpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            logger.LogWarning(
                "Rate limit excedido por {ClientIp} en {Method} {Path}",
                clientIp,
                context.HttpContext.Request.Method,
                context.HttpContext.Request.Path);

            var problem = new ProblemDetails
            {
                Status = StatusCodes.Status429TooManyRequests,
                Title = ReasonPhrases.GetReasonPhrase(StatusCodes.Status429TooManyRequests),
                Detail = "Demasiadas solicitudes seguidas. Espera un momento antes de reintentar.",
                Instance = context.HttpContext.Request.Path,
            };
            problem.Extensions["code"] = ErrorCodes.RateLimitExceeded;

            context.HttpContext.Response.ContentType = "application/problem+json";
            await context.HttpContext.Response.WriteAsJsonAsync(problem, cancellationToken);
        };

        Func<HttpContext, int, RateLimitPartition<string>> buildFixedPartition = (httpContext, limit) =>
        {
            string ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            return RateLimitPartition.GetFixedWindowLimiter(
                partitionKey: ip,
                factory: _ => new FixedWindowRateLimiterOptions
                {
                    PermitLimit = Math.Max(1, limit),
                    Window = TimeSpan.FromMinutes(Math.Max(1, windowMinutes)),
                    QueueLimit = 0,
                });
        };

        options.AddPolicy("create", httpContext => buildFixedPartition(httpContext, createPermitLimit));
        options.AddPolicy("write", httpContext => buildFixedPartition(httpContext, writePermitLimit));
        options.AddPolicy("read", httpContext => buildFixedPartition(httpContext, readPermitLimit));
    });

builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database");

builder.Services.AddScoped<IEventAccessPolicy, EventAccessPolicy>();
builder.Services.AddScoped<ISplitService, SplitService>();
builder.Services.AddScoped<IEventService, EventService>();
builder.Services.AddInfrastructure(builder.Configuration);

var app = builder.Build();

bool autoMigrate = app.Configuration.GetValue("Database:AutoMigrate", true);
if (autoMigrate)
{
    using var scope = app.Services.CreateScope();
    var initializer = scope.ServiceProvider.GetRequiredService<IDatabaseInitializer>();
    await initializer.InitializeAsync();
}

app.UseForwardedHeaders();
app.UseMiddleware<SecurityHeadersMiddleware>();
if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}
app.UseExceptionHandler();

app.UseStatusCodePages(async statusCodeContext =>
{
    var response = statusCodeContext.HttpContext.Response;
    if (response.HasStarted) return;

    int status = response.StatusCode;
    var problem = new ProblemDetails
    {
        Status = status,
        Title = ReasonPhrases.GetReasonPhrase(status),
        Detail = ReasonPhrases.GetReasonPhrase(status),
        Instance = statusCodeContext.HttpContext.Request.Path,
    };
    problem.Extensions["code"] = $"HTTP_{status}";

    response.ContentType = "application/problem+json";
    await response.WriteAsJsonAsync(problem);
});

bool swaggerEnabled = app.Environment.IsDevelopment()
    || app.Configuration.GetValue("Swagger:Enabled", false);
if (swaggerEnabled)
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (app.Configuration.GetValue("Security:EnableHttpsRedirection", false))
{
    app.UseHttpsRedirection();
}

if (origins is { Length: > 0 })
{
    app.UseCors();
}

app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

bool serveStaticWeb = app.Configuration.GetValue("Hosting:ServeStaticWeb", true)
    && !string.IsNullOrWhiteSpace(app.Environment.WebRootPath)
    && Directory.Exists(app.Environment.WebRootPath);

if (serveStaticWeb)
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

app.MapHealthChecks("/health", new HealthCheckOptions
{
    ResponseWriter = async (context, report) =>
    {
        context.Response.ContentType = "application/json";
        var payload = new
        {
            status = report.Status.ToString(),
            checks = report.Entries.Select(entry => new
            {
                name = entry.Key,
                status = entry.Value.Status.ToString(),
                description = entry.Value.Description,
            }),
        };
        await context.Response.WriteAsync(JsonSerializer.Serialize(payload));
    },
});

app.MapControllers();

app.Run();

public partial class Program { }
