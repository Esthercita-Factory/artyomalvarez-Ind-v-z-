using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace InDivizia.Infrastructure;

/// <summary>
/// Permite ejecutar comandos de EF Core (dotnet ef) directamente sobre InDivizia.Infrastructure
/// sin acoplar la infraestructura al proyecto web InDivizia.Api.
/// </summary>
public sealed class AppDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var provider = Environment.GetEnvironmentVariable("Database__Provider") ?? "Sqlite";
        var connection = Environment.GetEnvironmentVariable("ConnectionStrings__Migrations")
                         ?? Environment.GetEnvironmentVariable("ConnectionStrings__Default")
                         ?? "Data Source=indivizia.db";

        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(optionsBuilder, provider, connection);
        return new AppDbContext(optionsBuilder.Options);
    }
}
