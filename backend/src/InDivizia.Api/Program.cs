using System.Text.Json.Serialization;
using System.Threading.RateLimiting;
using InDivizia.Api.Middleware;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Application.Services;
using InDivizia.Infrastructure;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

const string corsPolicyName = "DefaultCors";
const string writeRateLimitPolicy = "write";
const long maxRequestBodyBytes = 1_000_000; // 1 MB

builder.WebHost.ConfigureKestrel(options =>
{
    options.Limits.MaxRequestBodySize = maxRequestBodyBytes;
});

var allowedOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>()
    ?? builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? [];

var writePermitLimit = builder.Configuration.GetValue<int?>("RateLimiting:WritePermitLimit")
    ?? builder.Configuration.GetValue("RateLimiting:PermitLimit", 100);
var writeWindowMinutes = builder.Configuration.GetValue("RateLimiting:WriteWindowMinutes", 1);

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ProblemDetailsExceptionHandler>();

builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
        options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()))
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            var errors = context.ModelState
                .Where(entry => entry.Value?.Errors.Count > 0)
                .ToDictionary(
                    entry => entry.Key,
                    entry => entry.Value!.Errors
                        .Select(e => string.IsNullOrWhiteSpace(e.ErrorMessage) ? "Valor inválido." : e.ErrorMessage)
                        .ToArray());

            var firstError = errors.Values
                .SelectMany(messages => messages)
                .FirstOrDefault() ?? "La solicitud contiene datos inválidos.";

            var problem = new ValidationProblemDetails(errors)
            {
                Status = StatusCodes.Status400BadRequest,
                Title = ReasonPhrases.GetReasonPhrase(StatusCodes.Status400BadRequest),
                Detail = firstError,
                Instance = context.HttpContext.Request.Path,
            };
            problem.Extensions["code"] = ErrorCodes.ModelValidation;

            return new BadRequestObjectResult(problem)
            {
                ContentTypes = { "application/problem+json" }
            };
        };
    });

builder.Services.AddCors(options =>
{
    options.AddPolicy(corsPolicyName, policy =>
    {
        if (allowedOrigins.Length > 0)
        {
            policy.WithOrigins(allowedOrigins)
                .AllowAnyHeader()
                .AllowAnyMethod();
        }
    });
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, cancellationToken) =>
    {
        var problem = new ProblemDetails
        {
            Status = StatusCodes.Status429TooManyRequests,
            Title = ReasonPhrases.GetReasonPhrase(StatusCodes.Status429TooManyRequests),
            Detail = "Demasiadas solicitudes. Intenta nuevamente en unos segundos.",
            Instance = context.HttpContext.Request.Path,
        };
        problem.Extensions["code"] = ErrorCodes.RateLimitExceeded;

        context.HttpContext.Response.ContentType = "application/problem+json";
        await context.HttpContext.Response.WriteAsJsonAsync(problem, cancellationToken);
    };

    options.AddPolicy(writeRateLimitPolicy, httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = Math.Max(1, writePermitLimit),
                Window = TimeSpan.FromMinutes(Math.Max(1, writeWindowMinutes)),
                QueueLimit = 0
            }));
});

builder.Services.AddHealthChecks();
builder.Services.AddScoped<ISplitService, SplitService>();
builder.Services.AddScoped<EventService>();
builder.Services.AddInfrastructure(builder.Configuration);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

if (builder.Configuration.GetValue("Database:AutoMigrate", true))
{
    var migrationsConn = builder.Configuration.GetConnectionString("Migrations");
    if (!string.IsNullOrWhiteSpace(migrationsConn))
    {
        await using var migrationDb = DependencyInjection.CreateMigrationDbContext(builder.Configuration);
        await ApplyDatabaseSchemaAsync(migrationDb);
    }
    else
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await ApplyDatabaseSchemaAsync(db);
    }
}

static async Task ApplyDatabaseSchemaAsync(AppDbContext db)
{
    if (db.Database.IsRelational() && db.Database.GetMigrations().Any())
    {
        await db.Database.MigrateAsync();
    }
    else
    {
        await db.Database.EnsureCreatedAsync();
    }
}

app.UseExceptionHandler();

app.UseStatusCodePages(async statusCodeContext =>
{
    var httpContext = statusCodeContext.HttpContext;
    if (httpContext.Response.HasStarted) return;

    int status = httpContext.Response.StatusCode;
    var problem = new ProblemDetails
    {
        Status = status,
        Title = ReasonPhrases.GetReasonPhrase(status),
        Instance = httpContext.Request.Path,
    };
    problem.Extensions["code"] = $"HTTP_{status}";

    httpContext.Response.ContentType = "application/problem+json";
    await httpContext.Response.WriteAsJsonAsync(problem);
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (builder.Configuration.GetValue<bool>("Security:EnableHttpsRedirection"))
{
    app.UseHttpsRedirection();
}

app.UseDefaultFiles();
app.UseStaticFiles();

if (allowedOrigins.Length > 0)
{
    app.UseCors(corsPolicyName);
}

app.UseRateLimiter();

app.MapHealthChecks("/health");
app.MapControllers();

app.Run();

public partial class Program { }
