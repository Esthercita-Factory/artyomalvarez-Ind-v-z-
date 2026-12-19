using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using InDivizia.Api.Contracts;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Application.Models;
using InDivizia.Domain.Entities;
using Microsoft.Extensions.DependencyInjection;

namespace InDivizia.Tests;

public class MobileAndArchitectureTests : IClassFixture<ApiFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly ApiFactory _factory;
    private readonly HttpClient _client;

    public MobileAndArchitectureTests(ApiFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthEndpoint_ReportsDatabaseHealthCheck()
    {
        var response = await _client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal("Healthy", doc.RootElement.GetProperty("status").GetString());
        var checks = doc.RootElement.GetProperty("checks").EnumerateArray().ToList();
        Assert.Contains(checks, c => c.GetProperty("name").GetString() == "database"
                                     && c.GetProperty("status").GetString() == "Healthy");
    }

    [Fact]
    public async Task ListMine_WithoutAuth_ReturnsUniformProblemDetails401()
    {
        var response = await _client.GetAsync("/api/v1/events");

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(ErrorCodes.UnauthorizedUser, await ReadProblemCodeAsync(response));
    }

    [Fact]
    public async Task MalformedJsonBody_ReturnsUniformProblemDetails400()
    {
        using var content = new StringContent("{ invalid json", Encoding.UTF8, "application/json");
        var response = await _client.PostAsync("/api/v1/events", content);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal(ErrorCodes.ModelValidation, await ReadProblemCodeAsync(response));
    }

    [Fact]
    public async Task CreateEventAndExpenses_PreservesModeReceiptPathAndUtcOrder()
    {
        var createResp = await _client.PostAsJsonAsync(
            "/api/v1/events",
            new CreateEventRequest("Paseo Android", "Viaje", 4, "simple"));

        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var created = await createResp.Content.ReadFromJsonAsync<CreateEventResponse>(JsonOptions);
        Assert.NotNull(created);
        Assert.Equal("simple", created!.Mode);

        // Modo inválido -> 400 EVENT_MODE_INVALID
        var badModeResp = await _client.PostAsJsonAsync(
            "/api/v1/events",
            new CreateEventRequest("Otro", "Viaje", 4, "invalid-mode"));
        Assert.Equal(HttpStatusCode.BadRequest, badModeResp.StatusCode);
        Assert.Equal(ErrorCodes.EventModeInvalid, await ReadProblemCodeAsync(badModeResp));

        // Agregar dos gastos con comprobante y verificar orden + UTC
        using var addFirst = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/events/{created.Id}/expenses")
        {
            Content = JsonContent.Create(new
            {
                paidBy = "Ana",
                description = "Peaje",
                category = "Pasajes",
                amount = 25m,
                receiptPath = $"user-1/{created.Id}/recibo1.jpg"
            })
        };
        addFirst.Headers.Add("X-Event-Token", created.EditToken);
        var firstResp = await _client.SendAsync(addFirst);
        Assert.Equal(HttpStatusCode.Created, firstResp.StatusCode);
        var firstExpense = await firstResp.Content.ReadFromJsonAsync<ExpenseResponse>(JsonOptions);
        Assert.Equal($"user-1/{created.Id}/recibo1.jpg", firstExpense!.ReceiptPath);
        Assert.NotNull(firstExpense.CreatedAt);

        using var addSecond = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/events/{created.Id}/expenses")
        {
            Content = JsonContent.Create(new
            {
                paidBy = "Luis",
                description = "Café",
                category = "Insumos",
                amount = 15m
            })
        };
        addSecond.Headers.Add("X-Event-Token", created.EditToken);
        Assert.Equal(HttpStatusCode.Created, (await _client.SendAsync(addSecond)).StatusCode);

        // Ruta inválida con traversal -> 400
        using var badReceipt = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/events/{created.Id}/expenses")
        {
            Content = JsonContent.Create(new
            {
                paidBy = "Luis",
                description = "Otro",
                category = "Otros",
                amount = 10m,
                receiptPath = "../secret.txt"
            })
        };
        badReceipt.Headers.Add("X-Event-Token", created.EditToken);
        Assert.Equal(HttpStatusCode.BadRequest, (await _client.SendAsync(badReceipt)).StatusCode);

        // Consultar evento completo y validar orden determinista y modo
        using var getReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        getReq.Headers.Add("X-Event-Token", created.ReadToken);
        var getResp = await _client.SendAsync(getReq);
        Assert.Equal(HttpStatusCode.OK, getResp.StatusCode);
        var evt = await getResp.Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        Assert.Equal("simple", evt!.Mode);
        Assert.Equal(2, evt.Expenses.Count);
        Assert.Equal("Ana", evt.Expenses[0].PaidBy);
        Assert.Equal("Luis", evt.Expenses[1].PaidBy);
    }

    [Fact]
    public async Task EventService_SupportsAuthenticatedOwnerAccessAndListing()
    {
        using var scope = _factory.Services.CreateScope();
        var service = scope.ServiceProvider.GetRequiredService<IEventService>();
        const string ownerId = "9f18a8ab-1111-4444-8888-1234567890ab";

        var first = await service.CreateAsync(
            new CreateEventCommand("Vaca 1", "Asado", 5, "massive", ownerId));
        var second = await service.CreateAsync(
            new CreateEventCommand("Vaca 2", "Viaje", 3, "simple", ownerId));

        // Dueño puede leer y editar sin necesidad de X-Event-Token
        var access = await service.GetAsync(first.Id, token: null, userId: ownerId, requireEdit: true);
        Assert.True(access.CanEdit);
        Assert.Equal("Vaca 1", access.Event.Name);

        await service.AddExpenseAsync(
            first.Id,
            token: null,
            userId: ownerId,
            new UpsertExpenseCommand("Sofía", "Carbón", Category.Insumos, 30m, "owner/r1.jpg"));

        // Otro usuario sin token no puede entrar
        var noAccess = await Assert.ThrowsAsync<AppException>(
            () => service.GetAsync(first.Id, token: null, userId: "other-user", requireEdit: false));
        Assert.Equal(ErrorCodes.TokenMissing, noAccess.Code);

        // Listado ordenado por última actualización descendente
        var mine = await service.ListOwnedAsync(ownerId);
        Assert.Equal(2, mine.Count);
        Assert.Equal(first.Id, mine[0].Id);
        Assert.Equal(second.Id, mine[1].Id);
    }

    [Fact]
    public async Task SwaggerDocument_ExposesMobileSecuritySchemesAndEndpoints()
    {
        var response = await _client.GetAsync("/swagger/v1/swagger.json");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var paths = doc.RootElement.GetProperty("paths");
        Assert.True(paths.TryGetProperty("/api/v1/events", out _));
        Assert.True(paths.TryGetProperty("/api/v1/events/{id}", out _));
        var schemes = doc.RootElement
            .GetProperty("components")
            .GetProperty("securitySchemes");
        Assert.True(schemes.TryGetProperty("Bearer", out _));
        Assert.True(schemes.TryGetProperty("EventToken", out _));
    }

    private static async Task<string?> ReadProblemCodeAsync(HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.TryGetProperty("code", out var prop) ? prop.GetString() : null;
    }
}
