using InDivizia.Application.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace InDivizia.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services, IConfiguration configuration)
    {
        services.AddDbContext<AppDbContext>((serviceProvider, options) =>
        {
            var config = serviceProvider.GetService<IConfiguration>() ?? configuration;
            var provider = config["Database:Provider"] ?? "Sqlite";
            var connection = config.GetConnectionString("Default")
                             ?? "Data Source=indivizia.db";

            ConfigureDbContext(options, provider, connection);
        });

        services.AddScoped<IEventRepository, EventRepository>();
        services.AddScoped<IDatabaseInitializer, DatabaseInitializer>();
        services.AddScoped<IDatabaseHealthProbe, DatabaseHealthProbe>();
        return services;
    }

    public static void ConfigureDbContext(
        DbContextOptionsBuilder options,
        string provider,
        string connectionString)
    {
        if (provider.Equals("Postgres", StringComparison.OrdinalIgnoreCase) ||
            provider.Equals("PostgreSQL", StringComparison.OrdinalIgnoreCase))
        {
            options.UseNpgsql(connectionString);
        }
        else
        {
            options.UseSqlite(connectionString);
        }
    }

    public static AppDbContext CreateMigrationDbContext(IConfiguration configuration)
    {
        var provider = configuration["Database:Provider"] ?? "Sqlite";
        var migrationsConn = configuration.GetConnectionString("Migrations");
        var connection = !string.IsNullOrWhiteSpace(migrationsConn)
            ? migrationsConn
            : configuration.GetConnectionString("Default") ?? "Data Source=indivizia.db";

        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        ConfigureDbContext(optionsBuilder, provider, connection);
        return new AppDbContext(optionsBuilder.Options);
    }
}
