using InDivizia.Api.Contracts;
using InDivizia.Application.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace InDivizia.Api.Controllers;

[ApiController]
[Route("api/v1/events")]
public class EventsController : ControllerBase
{
    private const string TokenHeader = "X-Event-Token";
    private readonly EventService _eventService;

    public EventsController(EventService eventService)
    {
        _eventService = eventService;
    }

    [HttpPost]
    [EnableRateLimiting("write")]
    public async Task<ActionResult<CreateEventResponse>> Create(
        [FromBody] CreateEventRequest request,
        CancellationToken ct)
    {
        var evt = await _eventService.CreateAsync(request.Name, request.Type, request.EstimatedPeople, ct);
        return CreatedAtAction(nameof(Get), new { id = evt.Id }, evt.ToCreateResponse());
    }

    [HttpGet("{id:guid}")]
    public async Task<ActionResult<EventResponse>> Get(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        CancellationToken ct)
    {
        var evt = await _eventService.GetAsync(id, token, requireEdit: false, ct);
        bool isEdit = EventService.IsEditToken(evt, token);
        return Ok(evt.ToEventResponse(includeEditToken: isEdit));
    }

    [HttpPatch("{id:guid}")]
    [EnableRateLimiting("write")]
    public async Task<ActionResult<EventResponse>> Update(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        [FromBody] UpdateEventRequest request,
        CancellationToken ct)
    {
        var aliases = request.Aliases?.Select(a => a.ToApplication()).ToList();
        var evt = await _eventService.UpdateAsync(
            id,
            token,
            request.Name,
            request.Type,
            request.EstimatedPeople,
            aliases,
            ct);
        return Ok(evt.ToEventResponse(includeEditToken: true));
    }

    [HttpDelete("{id:guid}")]
    [EnableRateLimiting("write")]
    public async Task<IActionResult> Delete(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        CancellationToken ct)
    {
        await _eventService.DeleteAsync(id, token, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/expenses")]
    [EnableRateLimiting("write")]
    public async Task<ActionResult<ExpenseResponse>> AddExpense(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        [FromBody] ExpenseRequest request,
        CancellationToken ct)
    {
        var expense = await _eventService.AddExpenseAsync(
            id,
            token,
            request.PaidBy,
            request.Description,
            request.Category,
            request.Amount,
            ct);
        return Created($"/api/v1/events/{id}/expenses/{expense.Id}", expense.ToResponse());
    }

    [HttpPut("{id:guid}/expenses/{expenseId:guid}")]
    [EnableRateLimiting("write")]
    public async Task<ActionResult<ExpenseResponse>> UpdateExpense(
        Guid id,
        Guid expenseId,
        [FromHeader(Name = TokenHeader)] string? token,
        [FromBody] ExpenseRequest request,
        CancellationToken ct)
    {
        var expense = await _eventService.UpdateExpenseAsync(
            id,
            expenseId,
            token,
            request.PaidBy,
            request.Description,
            request.Category,
            request.Amount,
            ct);
        return Ok(expense.ToResponse());
    }

    [HttpDelete("{id:guid}/expenses/{expenseId:guid}")]
    [EnableRateLimiting("write")]
    public async Task<IActionResult> DeleteExpense(
        Guid id,
        Guid expenseId,
        [FromHeader(Name = TokenHeader)] string? token,
        CancellationToken ct)
    {
        await _eventService.DeleteExpenseAsync(id, expenseId, token, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/expenses/batch")]
    [EnableRateLimiting("write")]
    public async Task<ActionResult<BatchResponse>> AddBatch(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        [FromBody] BatchRequest request,
        CancellationToken ct)
    {
        var result = await _eventService.AddBatchAsync(id, token, request.Names, request.Count, ct);
        return Ok(new BatchResponse(result.Added, result.GuestCounter));
    }

    [HttpGet("{id:guid}/settlement")]
    public async Task<ActionResult<SplitResponse>> Settlement(
        Guid id,
        [FromHeader(Name = TokenHeader)] string? token,
        CancellationToken ct)
    {
        var evt = await _eventService.GetAsync(id, token, requireEdit: false, ct);
        var result = _eventService.CalculateSettlement(evt);
        return Ok(result.ToResponse());
    }
}
