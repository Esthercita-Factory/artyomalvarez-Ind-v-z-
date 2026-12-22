using InDivizia.Application.Common;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;

namespace InDivizia.Api.Middleware;

public sealed class ProblemDetailsExceptionHandler : IExceptionHandler
{
    private readonly ILogger<ProblemDetailsExceptionHandler> _logger;
    private readonly IHostEnvironment _env;

    public ProblemDetailsExceptionHandler(
        ILogger<ProblemDetailsExceptionHandler> logger,
        IHostEnvironment env)
    {
        _logger = logger;
        _env = env;
    }

    public async ValueTask<bool> TryHandleAsync(
        HttpContext httpContext,
        Exception exception,
        CancellationToken cancellationToken)
    {
        int statusCode;
        string code;
        string detail;

        switch (exception)
        {
            case AppException appEx:
                statusCode = appEx.StatusCode;
                code = appEx.Code;
                detail = appEx.Message;
                if (statusCode is StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden)
                {
                    _logger.LogWarning(
                        "Acceso rechazado ({StatusCode}, {Code}) en {Method} {Path}",
                        statusCode,
                        code,
                        httpContext.Request.Method,
                        httpContext.Request.Path);
                }
                break;

            case BadHttpRequestException badRequestEx:
                statusCode = badRequestEx.StatusCode;
                code = ErrorCodes.InvalidJson;
                detail = "El cuerpo de la solicitud no tiene un formato JSON válido o supera el límite permitido.";
                break;

            case ArgumentException argEx:
                _logger.LogWarning(argEx, "ArgumentException no mapeada en {Path}", httpContext.Request.Path);
                statusCode = StatusCodes.Status400BadRequest;
                code = ErrorCodes.SplitValidationError;
                detail = _env.IsDevelopment()
                    ? argEx.Message
                    : "Los datos ingresados no son válidos.";
                break;

            case TimeoutException:
                _logger.LogWarning(exception, "Timeout al procesar {Path}", httpContext.Request.Path);
                statusCode = StatusCodes.Status503ServiceUnavailable;
                code = ErrorCodes.DatabaseUnavailable;
                detail = "El servicio tardó demasiado en responder. Inténtalo de nuevo en unos segundos.";
                break;

            default:
                _logger.LogError(exception, "Error no controlado al procesar {Path}", httpContext.Request.Path);
                statusCode = StatusCodes.Status500InternalServerError;
                code = ErrorCodes.InternalError;
                detail = _env.IsDevelopment()
                    ? exception.Message
                    : "Ocurrió un error interno al procesar la solicitud.";
                break;
        }

        var problem = new ProblemDetails
        {
            Status = statusCode,
            Title = ReasonPhrases.GetReasonPhrase(statusCode),
            Detail = detail,
            Instance = httpContext.Request.Path,
        };
        problem.Extensions["code"] = code;

        httpContext.Response.StatusCode = statusCode;
        httpContext.Response.ContentType = "application/problem+json";
        await httpContext.Response.WriteAsJsonAsync(problem, cancellationToken);
        return true;
    }
}
