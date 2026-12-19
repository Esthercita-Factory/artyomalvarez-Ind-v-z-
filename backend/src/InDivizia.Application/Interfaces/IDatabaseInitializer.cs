namespace InDivizia.Application.Interfaces;

/// <summary>
/// Abstracción para inicializar o migrar el almacenamiento al arrancar la aplicación.
/// </summary>
public interface IDatabaseInitializer
{
    Task InitializeAsync(CancellationToken ct = default);
}
