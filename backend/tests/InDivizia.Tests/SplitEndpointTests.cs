using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using InDivizia.Api.Contracts;
using InDivizia.Application.Common;
using InDivizia.Domain.Entities;

namespace InDivizia.Tests;

public class SplitEndpointTests : IClassFixture<ApiFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly HttpClient _client;

    public SplitEndpointTests(ApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task PostSplit_WithValidPayload_ReturnsOkAndOptimalTransfers()
    {
        var payload = new[]
        {
            new { paidBy = "Ana", description = "Carne", category = "Insumos", amount = 110m },
            new { paidBy = "Beto", description = "Nada", category = "Otros", amount = 0m },
            new { paidBy = "Carla", description = "Bebidas", category = "Insumos", amount = 70m },
            new { paidBy = "Diego", description = "Hielo", category = "Otros", amount = 10m },
            new { paidBy = "Elena", description = "Postre", category = "Insumos", amount = 110m },
        };

        var response = await _client.PostAsJsonAsync("/api/split", payload);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<SplitResponse>(JsonOptions);
        Assert.NotNull(body);
        Assert.Equal(300m, body!.Total);
        Assert.Equal(5, body.People.Count);
        Assert.Equal(3, body.Transfers.Count);
    }

    [Fact]
    public async Task PostSplit_WithNegativeAmount_ReturnsProblemDetailsWithCode()
    {
        var payload = new[]
        {
            new ExpenseRequest("Ana", "Carne", Category.Insumos, -10m),
        };

        var response = await _client.PostAsJsonAsync("/api/split", payload);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(ErrorCodes.AmountNegative, doc.RootElement.GetProperty("code").GetString());
        Assert.Equal(400, doc.RootElement.GetProperty("status").GetInt32());
    }

    [Fact]
    public async Task PostSplit_WithInvalidCategoryEnum_ReturnsModelValidationProblemDetails()
    {
        const string json = """[{"paidBy":"Ana","description":"X","category":"Inexistente","amount":10}]""";
        using var content = new StringContent(json, Encoding.UTF8, "application/json");

        var response = await _client.PostAsync("/api/split", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(ErrorCodes.ModelValidation, doc.RootElement.GetProperty("code").GetString());
    }

    [Fact]
    public async Task GetHealth_ReturnsHealthy()
    {
        var response = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }
}
