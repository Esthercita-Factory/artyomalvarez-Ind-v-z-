namespace InDivizia.Application.Interfaces;

/// <summary>
/// Verifica conectividad con el motor de base de datos configurado.
/// </summary>
public interface IDatabaseHealthProbe
{
    Task<bool> CanConnectAsync(CancellationToken ct = default);
}
