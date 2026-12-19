using InDivizia.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;

namespace InDivizia.Tests;

public class DatabaseConfigTests
{
    [Theory]
    [InlineData("Postgres")]
    [InlineData("PostgreSQL")]
    [InlineData("postgres")]
    public void ConfigureDbContext_WithPostgresProvider_UsesNpgsql(string provider)
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();

        DependencyInjection.ConfigureDbContext(
            optionsBuilder,
            provider,
            "Host=aws-0-us-east-1.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.demo;Password=secret;SSL Mode=Require;Command Timeout=60");

        using var db = new AppDbContext(optionsBuilder.Options);
        Assert.Contains("Npgsql", db.Database.ProviderName, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ConfigureDbContext_WithSqliteProvider_UsesSqlite()
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();

        DependencyInjection.ConfigureDbContext(optionsBuilder, "Sqlite", "Data Source=:memory:");

        using var db = new AppDbContext(optionsBuilder.Options);
        Assert.Contains("Sqlite", db.Database.ProviderName, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void CreateMigrationDbContext_PrefersMigrationsConnectionOverDefault()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["ConnectionStrings:Default"] = "Data Source=runtime.db",
                ["ConnectionStrings:Migrations"] = "Data Source=migrations-only.db",
            })
            .Build();

        using var db = DependencyInjection.CreateMigrationDbContext(config);

        Assert.Equal("Data Source=migrations-only.db", db.Database.GetConnectionString());
    }

    [Fact]
    public void CreateMigrationDbContext_FallsBackToDefaultWhenMigrationsIsBlank()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["ConnectionStrings:Default"] = "Data Source=runtime.db",
                ["ConnectionStrings:Migrations"] = "   ",
            })
            .Build();

        using var db = DependencyInjection.CreateMigrationDbContext(config);

        Assert.Equal("Data Source=runtime.db", db.Database.GetConnectionString());
    }

    [Fact]
    public void GenerateCreateScript_ForPostgres_IncludesEventsExpensesAndAliasesTables()
    {
        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        DependencyInjection.ConfigureDbContext(
            optionsBuilder,
            "Postgres",
            "Host=localhost;Database=postgres;Username=postgres;Password=secret");

        using var db = new AppDbContext(optionsBuilder.Options);
        var script = db.Database.GenerateCreateScript();

        Assert.Contains("CREATE TABLE events", script);
        Assert.Contains("CREATE TABLE expenses", script);
        Assert.Contains("CREATE TABLE person_aliases", script);
        Assert.Contains("\"OwnerUserId\"", script);
        Assert.Contains("\"ReceiptPath\"", script);
    }
}
