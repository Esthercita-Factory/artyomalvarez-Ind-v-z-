using InDivizia.Application.Interfaces;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace InDivizia.Api.Health;

public sealed class DatabaseHealthCheck : IHealthCheck
{
    private readonly IDatabaseHealthProbe _probe;

    public DatabaseHealthCheck(IDatabaseHealthProbe probe)
    {
        _probe = probe;
    }

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        bool canConnect = await _probe.CanConnectAsync(cancellationToken);
        return canConnect
            ? HealthCheckResult.Healthy("Conexión con la base de datos operativa.")
            : HealthCheckResult.Unhealthy("No se pudo conectar con la base de datos.");
    }
}
