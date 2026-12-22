using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;

namespace InDivizia.Tests;

public sealed class ApiFactory : WebApplicationFactory<Program>
{
    private readonly IReadOnlyDictionary<string, string?>? _overrides;
    private readonly string _dbPath = Path.Combine(
        Path.GetTempPath(),
        $"indivizia-test-{Guid.NewGuid():N}.db");

    public ApiFactory() : this(null) { }

    private ApiFactory(IReadOnlyDictionary<string, string?>? overrides)
    {
        _overrides = overrides;
    }

    internal static ApiFactory WithOverrides(IReadOnlyDictionary<string, string?> overrides) =>
        new(overrides);

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.ConfigureAppConfiguration((_, config) =>
        {
            var values = new Dictionary<string, string?>
            {
                ["Database:Provider"] = "Sqlite",
                ["ConnectionStrings:Default"] = $"Data Source={_dbPath}",
                ["Supabase:Url"] = "",
                ["Swagger:Enabled"] = "true",
                ["RateLimiting:CreatePermitLimit"] = "1000",
                ["RateLimiting:WritePermitLimit"] = "1000",
                ["RateLimiting:ReadPermitLimit"] = "1000",
                ["RateLimiting:WriteWindowMinutes"] = "1",
            };
            if (_overrides is not null)
            {
                foreach (var kv in _overrides)
                {
                    values[kv.Key] = kv.Value;
                }
            }

            config.AddInMemoryCollection(values);
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;

        foreach (var path in new[] { _dbPath, $"{_dbPath}-shm", $"{_dbPath}-wal" })
        {
            try
            {
                if (File.Exists(path)) File.Delete(path);
            }
            catch
            {
                // Ignorar limpieza temporal en Windows/Linux si el handle tarda en soltarse.
            }
        }
    }
}
