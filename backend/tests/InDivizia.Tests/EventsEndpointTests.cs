using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using InDivizia.Api.Contracts;
using InDivizia.Application.Common;
using InDivizia.Domain.Entities;

namespace InDivizia.Tests;

public class EventsEndpointTests : IClassFixture<ApiFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly HttpClient _client;

    public EventsEndpointTests(ApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task CreateAndReadEvent_RespectsReadAndEditTokens()
    {
        var createResp = await _client.PostAsJsonAsync(
            "/api/v1/events",
            new CreateEventRequest("Asado del finde", "Asado", 8));

        Assert.Equal(HttpStatusCode.Created, createResp.StatusCode);
        var created = await createResp.Content.ReadFromJsonAsync<CreateEventResponse>(JsonOptions);
        Assert.NotNull(created);
        Assert.Equal(64, created!.EditToken.Length);
        Assert.Equal(64, created.ReadToken.Length);
        Assert.NotEqual(created.EditToken, created.ReadToken);

        // Sin token -> 401 TOKEN_MISSING
        var noTokenResp = await _client.GetAsync($"/api/v1/events/{created.Id}");
        Assert.Equal(HttpStatusCode.Unauthorized, noTokenResp.StatusCode);
        Assert.Equal(ErrorCodes.TokenMissing, await ReadProblemCodeAsync(noTokenResp));

        // Token incorrecto -> 403 TOKEN_INVALID
        using var badReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        badReq.Headers.Add("X-Event-Token", "wrong-token");
        var badResp = await _client.SendAsync(badReq);
        Assert.Equal(HttpStatusCode.Forbidden, badResp.StatusCode);
        Assert.Equal(ErrorCodes.TokenInvalid, await ReadProblemCodeAsync(badResp));

        // ReadToken -> 200 OK sin editToken
        using var readReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        readReq.Headers.Add("X-Event-Token", created.ReadToken);
        var readResp = await _client.SendAsync(readReq);
        Assert.Equal(HttpStatusCode.OK, readResp.StatusCode);
        var readBody = await readResp.Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        Assert.Null(readBody!.EditToken);
        Assert.Equal(created.ReadToken, readBody.ReadToken);

        // EditToken -> 200 OK con editToken
        using var editReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        editReq.Headers.Add("X-Event-Token", created.EditToken);
        var editResp = await _client.SendAsync(editReq);
        Assert.Equal(HttpStatusCode.OK, editResp.StatusCode);
        var editBody = await editResp.Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        Assert.Equal(created.EditToken, editBody!.EditToken);
    }

    [Fact]
    public async Task FullEventLifecycle_ExpensesBatchAliasesSettlementAndDelete_WorksEndToEnd()
    {
        var createResp = await _client.PostAsJsonAsync(
            "/api/v1/events",
            new CreateEventRequest("Viaje", "Viaje", 5));
        var created = await createResp.Content.ReadFromJsonAsync<CreateEventResponse>(JsonOptions);
        Assert.NotNull(created);

        // ReadToken no puede escribir -> 403
        using var forbiddenWrite = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/v1/events/{created!.Id}/expenses")
        {
            Content = JsonContent.Create(new { paidBy = "Ana", description = "Bus", category = "Pasajes", amount = 90m })
        };
        forbiddenWrite.Headers.Add("X-Event-Token", created.ReadToken);
        var forbiddenResp = await _client.SendAsync(forbiddenWrite);
        Assert.Equal(HttpStatusCode.Forbidden, forbiddenResp.StatusCode);

        // Agregar gasto con EditToken -> 201
        using var addReq = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/v1/events/{created.Id}/expenses")
        {
            Content = JsonContent.Create(new { paidBy = "Ana", description = "Bus", category = "Pasajes", amount = 90m })
        };
        addReq.Headers.Add("X-Event-Token", created.EditToken);
        var addResp = await _client.SendAsync(addReq);
        Assert.Equal(HttpStatusCode.Created, addResp.StatusCode);
        var addedExpense = await addResp.Content.ReadFromJsonAsync<ExpenseResponse>(JsonOptions);
        Assert.NotNull(addedExpense);

        // Batch con nombres (deduplicando tildes) + count = 2
        using var batchReq = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/v1/events/{created.Id}/expenses/batch")
        {
            Content = JsonContent.Create(new BatchRequest(["José", "Jose", "Ana"], 1))
        };
        batchReq.Headers.Add("X-Event-Token", created.EditToken);
        var batchResp = await _client.SendAsync(batchReq);
        Assert.Equal(HttpStatusCode.OK, batchResp.StatusCode);
        var batchBody = await batchResp.Content.ReadFromJsonAsync<BatchResponse>(JsonOptions);
        // Solo José (nuevo) + Invitado 1 = 2 agregados
        Assert.Equal(2, batchBody!.Added);
        Assert.Equal(1, batchBody.GuestCounter);

        // Renombrar Invitado 1 a "Pedro" vía PUT y verificar que el siguiente batch usa Invitado 2
        using var getEvtReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        getEvtReq.Headers.Add("X-Event-Token", created.EditToken);
        var evtState = await (await _client.SendAsync(getEvtReq)).Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        var guestExpense = evtState!.Expenses.Single(e => e.PaidBy == "Invitado 1");

        using var putReq = new HttpRequestMessage(
            HttpMethod.Put,
            $"/api/v1/events/{created.Id}/expenses/{guestExpense.Id}")
        {
            Content = JsonContent.Create(new { paidBy = "Pedro", description = "No compró", category = "Otros", amount = 0m })
        };
        putReq.Headers.Add("X-Event-Token", created.EditToken);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(putReq)).StatusCode);

        using var batch2Req = new HttpRequestMessage(
            HttpMethod.Post,
            $"/api/v1/events/{created.Id}/expenses/batch")
        {
            Content = JsonContent.Create(new BatchRequest(null, 1))
        };
        batch2Req.Headers.Add("X-Event-Token", created.EditToken);
        var batch2Body = await (await _client.SendAsync(batch2Req)).Content.ReadFromJsonAsync<BatchResponse>(JsonOptions);
        Assert.Equal(2, batch2Body!.GuestCounter);

        // Actualizar aliases vía PATCH (normaliza personKey y omite vacíos)
        using var patchReq = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created.Id}")
        {
            Content = JsonContent.Create(new UpdateEventRequest(
                Name: "Viaje al mar",
                Aliases: [new AliasDto("  Ána ", "@ana-nequi"), new AliasDto("Pedro", "  ")]))
        };
        patchReq.Headers.Add("X-Event-Token", created.EditToken);
        var patchResp = await _client.SendAsync(patchReq);
        Assert.Equal(HttpStatusCode.OK, patchResp.StatusCode);
        var patched = await patchResp.Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        Assert.Equal("Viaje al mar", patched!.Name);
        var singleAlias = Assert.Single(patched.Aliases);
        Assert.Equal("ana", singleAlias.PersonKey);
        Assert.Equal("@ana-nequi", singleAlias.Alias);

        using var patchSameAlias = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created.Id}")
        {
            Content = JsonContent.Create(new UpdateEventRequest(
                Aliases: [new AliasDto("Ána", "@ana-nequi")]))
        };
        patchSameAlias.Headers.Add("X-Event-Token", created.EditToken);
        var repeatAliasResponse = await _client.SendAsync(patchSameAlias);
        Assert.Equal(HttpStatusCode.OK, repeatAliasResponse.StatusCode);

        // Calcular liquidación con ReadToken
        using var settleReq = new HttpRequestMessage(
            HttpMethod.Get,
            $"/api/v1/events/{created.Id}/settlement");
        settleReq.Headers.Add("X-Event-Token", created.ReadToken);
        var settleResp = await _client.SendAsync(settleReq);
        Assert.Equal(HttpStatusCode.OK, settleResp.StatusCode);
        var settlement = await settleResp.Content.ReadFromJsonAsync<SplitResponse>(JsonOptions);
        Assert.Equal(90m, settlement!.Total);
        Assert.Equal(4, settlement.People.Count);
        Assert.Equal(3, settlement.Transfers.Count);

        // Eliminar evento y comprobar 404
        using var delReq = new HttpRequestMessage(HttpMethod.Delete, $"/api/v1/events/{created.Id}");
        delReq.Headers.Add("X-Event-Token", created.EditToken);
        Assert.Equal(HttpStatusCode.NoContent, (await _client.SendAsync(delReq)).StatusCode);

        using var afterDelReq = new HttpRequestMessage(HttpMethod.Get, $"/api/v1/events/{created.Id}");
        afterDelReq.Headers.Add("X-Event-Token", created.ReadToken);
        var afterDelResp = await _client.SendAsync(afterDelReq);
        Assert.Equal(HttpStatusCode.NotFound, afterDelResp.StatusCode);
        Assert.Equal(ErrorCodes.EventNotFound, await ReadProblemCodeAsync(afterDelResp));
    }

    [Fact]
    public async Task UpdateAliases_RejectsNullDuplicateAndOversizedLists()
    {
        var createResp = await _client.PostAsJsonAsync(
            "/api/v1/events",
            new CreateEventRequest("Evento de alias", "Juntada", 2));
        var created = await createResp.Content.ReadFromJsonAsync<CreateEventResponse>(JsonOptions);
        Assert.NotNull(created);

        using var validAliasRequest = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created!.Id}")
        {
            Content = JsonContent.Create(new UpdateEventRequest(
                Aliases: [new AliasDto("Ana", "@cuenta-anterior")]))
        };
        validAliasRequest.Headers.Add("X-Event-Token", created.EditToken);
        Assert.Equal(HttpStatusCode.OK, (await _client.SendAsync(validAliasRequest)).StatusCode);

        using var nullAliasRequest = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created.Id}")
        {
            Content = JsonContent.Create(new { aliases = new object?[] { null } })
        };
        nullAliasRequest.Headers.Add("X-Event-Token", created.EditToken);
        var nullAliasResponse = await _client.SendAsync(nullAliasRequest);
        Assert.Equal(HttpStatusCode.BadRequest, nullAliasResponse.StatusCode);

        using var duplicateAliasRequest = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created.Id}")
        {
            Content = JsonContent.Create(new UpdateEventRequest(
                Aliases: [new AliasDto("Jose", "@uno"), new AliasDto("José", "@dos")]))
        };
        duplicateAliasRequest.Headers.Add("X-Event-Token", created.EditToken);
        var duplicateAliasResponse = await _client.SendAsync(duplicateAliasRequest);
        Assert.Equal(HttpStatusCode.BadRequest, duplicateAliasResponse.StatusCode);
        Assert.Equal(ErrorCodes.AliasInvalid, await ReadProblemCodeAsync(duplicateAliasResponse));

        var aliases = Enumerable.Range(0, 501)
            .Select(index => new AliasDto($"Persona {index}", $"@cuenta{index}"))
            .ToList();
        using var oversizedAliasRequest = new HttpRequestMessage(
            HttpMethod.Patch,
            $"/api/v1/events/{created.Id}")
        {
            Content = JsonContent.Create(new UpdateEventRequest(Aliases: aliases))
        };
        oversizedAliasRequest.Headers.Add("X-Event-Token", created.EditToken);
        var oversizedAliasResponse = await _client.SendAsync(oversizedAliasRequest);
        Assert.Equal(HttpStatusCode.BadRequest, oversizedAliasResponse.StatusCode);
        Assert.Equal(ErrorCodes.TooManyAliases, await ReadProblemCodeAsync(oversizedAliasResponse));

        using var getRequest = new HttpRequestMessage(
            HttpMethod.Get,
            $"/api/v1/events/{created.Id}");
        getRequest.Headers.Add("X-Event-Token", created.ReadToken);
        var getResponse = await _client.SendAsync(getRequest);
        var eventResponse = await getResponse.Content.ReadFromJsonAsync<EventResponse>(JsonOptions);
        Assert.Equal("@cuenta-anterior", Assert.Single(eventResponse!.Aliases).Alias);
    }

    private static async Task<string?> ReadProblemCodeAsync(HttpResponseMessage response)
    {
        using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return doc.RootElement.TryGetProperty("code", out var prop) ? prop.GetString() : null;
    }
}
