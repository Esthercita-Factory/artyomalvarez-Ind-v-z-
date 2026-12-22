using System.Security.Claims;
using InDivizia.Api.Contracts;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Application.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace InDivizia.Api.Controllers;

[ApiController]
[Route("api/v1/events")]
[Produces("application/json")]
public class EventsController : ControllerBase
{
    private readonly IEventService _events;

    public EventsController(IEventService events)
    {
        _events = events;
    }

    [HttpGet]
    [Authorize]
    [EnableRateLimiting("read")]
    [ProducesResponseType(typeof(IReadOnlyList<EventSummaryResponse>), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<IReadOnlyList<EventSummaryResponse>>> ListMine(
        [FromQuery] int limit = ValidationRules.DefaultListLimit,
        CancellationToken ct = default)
    {
        var userId = GetAuthenticatedUserId();
        if (string.IsNullOrEmpty(userId))
        {
            throw new AppException(
                ErrorCodes.UnauthorizedUser,
                "Se requiere iniciar sesión para listar tus vacas.",
                StatusCodes.Status401Unauthorized);
        }

        var items = await _events.ListOwnedAsync(userId, limit, ct);
        return Ok(items.Select(e => e.ToSummaryResponse()).ToList());
    }

    [HttpPost]
    [EnableRateLimiting("create")]
    [ProducesResponseType(typeof(CreateEventResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<CreateEventResponse>> Create(
        [FromBody] CreateEventRequest? request,
        CancellationToken ct)
    {
        if (request is null)
            throw new AppException(ErrorCodes.EventNameRequired, "El cuerpo de la solicitud es obligatorio.");

        var evt = await _events.CreateAsync(
            new CreateEventCommand(
                request.Name,
                request.Type,
                request.EstimatedPeople,
                request.Mode,
                OwnerUserId: GetAuthenticatedUserId()),
            ct);

        return CreatedAtAction(
            nameof(GetById),
            new { id = evt.Id },
            evt.ToCreateResponse());
    }

    [HttpGet("{id:guid}")]
    [EnableRateLimiting("read")]
    [ProducesResponseType(typeof(EventResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<EventResponse>> GetById(
        Guid id,
        [FromHeader(Name = "X-Event-Token")] string? token,
        CancellationToken ct)
    {
        var access = await _events.GetAsync(
            id,
            token,
            userId: GetAuthenticatedUserId(),
            requireEdit: false,
            ct);

        return Ok(access.Event.ToResponse(includeEditToken: access.CanEdit));
    }

    [HttpPatch("{id:guid}")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(typeof(EventResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<EventResponse>> Update(
        Guid id,
        [FromHeader(Name = "X-Event-Token")] string? token,
        [FromBody] UpdateEventRequest? request,
        CancellationToken ct)
    {
        if (request is null)
            throw new AppException(ErrorCodes.SplitValidationError, "El cuerpo de la solicitud es obligatorio.");

        if (request.Aliases?.Any(alias => alias is null) == true)
            throw new AppException(ErrorCodes.AliasInvalid, "La lista contiene un alias nulo.");

        var aliases = request.Aliases?
            .Select(a => new PersonAliasInput(a.PersonKey, a.Alias))
            .ToList();

        var evt = await _events.UpdateAsync(
            id,
            token,
            GetAuthenticatedUserId(),
            new UpdateEventCommand(
                request.Name,
                request.Type,
                request.EstimatedPeople,
                request.Mode,
                aliases),
            ct);

        return Ok(evt.ToResponse(includeEditToken: true));
    }

    [HttpDelete("{id:guid}")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Delete(
        Guid id,
        [FromHeader(Name = "X-Event-Token")] string? token,
        CancellationToken ct)
    {
        await _events.DeleteAsync(id, token, GetAuthenticatedUserId(), ct);
        return NoContent();
    }

    [HttpPost("{eventId:guid}/expenses")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(typeof(ExpenseResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ExpenseResponse>> AddExpense(
        Guid eventId,
        [FromHeader(Name = "X-Event-Token")] string? token,
        [FromBody] ExpenseRequest? request,
        CancellationToken ct)
    {
        if (request is null)
            throw new AppException(ErrorCodes.ExpensePaidByRequired, "El cuerpo del gasto es obligatorio.");

        var expense = await _events.AddExpenseAsync(
            eventId,
            token,
            GetAuthenticatedUserId(),
            new UpsertExpenseCommand(
                request.PaidBy,
                request.Description,
                request.Category,
                request.Amount,
                request.ReceiptPath),
            ct);

        return StatusCode(StatusCodes.Status201Created, expense.ToResponse());
    }

    [HttpPut("{eventId:guid}/expenses/{expenseId:guid}")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(typeof(ExpenseResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ExpenseResponse>> UpdateExpense(
        Guid eventId,
        Guid expenseId,
        [FromHeader(Name = "X-Event-Token")] string? token,
        [FromBody] ExpenseRequest? request,
        CancellationToken ct)
    {
        if (request is null)
            throw new AppException(ErrorCodes.ExpensePaidByRequired, "El cuerpo del gasto es obligatorio.");

        var expense = await _events.UpdateExpenseAsync(
            eventId,
            expenseId,
            token,
            GetAuthenticatedUserId(),
            new UpsertExpenseCommand(
                request.PaidBy,
                request.Description,
                request.Category,
                request.Amount,
                request.ReceiptPath),
            ct);

        return Ok(expense.ToResponse());
    }

    [HttpDelete("{eventId:guid}/expenses/{expenseId:guid}")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteExpense(
        Guid eventId,
        Guid expenseId,
        [FromHeader(Name = "X-Event-Token")] string? token,
        CancellationToken ct)
    {
        await _events.DeleteExpenseAsync(eventId, expenseId, token, GetAuthenticatedUserId(), ct);
        return NoContent();
    }

    [HttpPost("{eventId:guid}/expenses/batch")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(typeof(BatchResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<BatchResponse>> AddBatch(
        Guid eventId,
        [FromHeader(Name = "X-Event-Token")] string? token,
        [FromBody] BatchRequest? request,
        CancellationToken ct)
    {
        if (request is null)
            throw new AppException(ErrorCodes.BatchEmpty, "El cuerpo del lote es obligatorio.");

        var result = await _events.AddBatchAsync(
            eventId,
            token,
            GetAuthenticatedUserId(),
            new BatchAddCommand(request.Names, request.Count),
            ct);

        return Ok(result.ToResponse());
    }

    [HttpPost("{id:guid}/rotate-tokens")]
    [EnableRateLimiting("write")]
    [ProducesResponseType(typeof(RotateTokensResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RotateTokensResponse>> RotateTokens(
        Guid id,
        [FromHeader(Name = "X-Event-Token")] string? token,
        [FromBody] RotateTokensRequest? request,
        CancellationToken ct)
    {
        var evt = await _events.RotateTokensAsync(
            id,
            token,
            GetAuthenticatedUserId(),
            rotateReadToken: request?.RotateReadToken ?? true,
            rotateEditToken: request?.RotateEditToken ?? false,
            ct);

        return Ok(new RotateTokensResponse(evt.Id, evt.EditToken, evt.ReadToken));
    }

    [HttpGet("{eventId:guid}/settlement")]
    [EnableRateLimiting("read")]
    [ProducesResponseType(typeof(SplitResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status404NotFound)]
    public async Task<ActionResult<SplitResponse>> Settlement(
        Guid eventId,
        [FromHeader(Name = "X-Event-Token")] string? token,
        CancellationToken ct)
    {
        var access = await _events.GetAsync(
            eventId,
            token,
            userId: GetAuthenticatedUserId(),
            requireEdit: false,
            ct);

        var split = _events.CalculateSettlement(access.Event);
        return Ok(split.ToResponse());
    }

    private string? GetAuthenticatedUserId()
    {
        if (User.Identity?.IsAuthenticated != true)
            return null;

        return User.FindFirstValue("sub")
               ?? User.FindFirstValue(ClaimTypes.NameIdentifier);
    }
}
