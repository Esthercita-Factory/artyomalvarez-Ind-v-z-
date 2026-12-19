using System.Data;
using InDivizia.Application.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;

namespace InDivizia.Infrastructure;

public sealed class DatabaseInitializer : IDatabaseInitializer
{
    private readonly AppDbContext _db;
    private readonly IConfiguration _configuration;

    public DatabaseInitializer(AppDbContext db, IConfiguration configuration)
    {
        _db = db;
        _configuration = configuration;
    }

    public async Task InitializeAsync(CancellationToken ct = default)
    {
        var migrationsConnection = _configuration.GetConnectionString("Migrations");
        if (!string.IsNullOrWhiteSpace(migrationsConnection))
        {
            await using var migrationDb = DependencyInjection.CreateMigrationDbContext(_configuration);
            await ApplySchemaAsync(migrationDb, ct);
            return;
        }

        await ApplySchemaAsync(_db, ct);
    }

    private static async Task ApplySchemaAsync(AppDbContext db, CancellationToken ct)
    {
        if (!db.Database.IsRelational())
        {
            await db.Database.EnsureCreatedAsync(ct);
            return;
        }

        if (db.Database.GetMigrations().Any())
        {
            await db.Database.MigrateAsync(ct);
            return;
        }

        // En Supabase PostgreSQL existen tablas internas en otros esquemas (auth, storage, realtime),
        // lo que hace que EnsureCreatedAsync() crea que ya hay tablas y omita crear las de public.
        if (db.Database.IsNpgsql())
        {
            if (!await PostgresPublicTableExistsAsync(db, "events", ct))
            {
                var creator = db.Database.GetService<IRelationalDatabaseCreator>();
                await creator.CreateTablesAsync(ct);
            }

            return;
        }

        await db.Database.EnsureCreatedAsync(ct);
    }

    private static async Task<bool> PostgresPublicTableExistsAsync(
        AppDbContext db,
        string tableName,
        CancellationToken ct)
    {
        var conn = db.Database.GetDbConnection();
        bool shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose)
            await conn.OpenAsync(ct);

        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText =
                "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = @name);";
            var param = cmd.CreateParameter();
            param.ParameterName = "@name";
            param.Value = tableName;
            cmd.Parameters.Add(param);

            var scalar = await cmd.ExecuteScalarAsync(ct);
            return scalar is not null and not DBNull && Convert.ToBoolean(scalar);
        }
        finally
        {
            if (shouldClose)
                await conn.CloseAsync();
        }
    }
}

public sealed class DatabaseHealthProbe : IDatabaseHealthProbe
{
    private readonly AppDbContext _db;

    public DatabaseHealthProbe(AppDbContext db)
    {
        _db = db;
    }

    public async Task<bool> CanConnectAsync(CancellationToken ct = default)
    {
        try
        {
            return await _db.Database.CanConnectAsync(ct);
        }
        catch
        {
            return false;
        }
    }
}
