using InDivizia.Application.Models;
using InDivizia.Domain.Entities;

namespace InDivizia.Application.Interfaces;

public interface IEventService
{
    Task<Event> CreateAsync(CreateEventCommand command, CancellationToken ct = default);

    Task<IReadOnlyList<Event>> ListOwnedAsync(
        string ownerUserId,
        int limit = 50,
        CancellationToken ct = default);

    Task<EventAccessResult> GetAsync(
        Guid id,
        string? token,
        string? userId = null,
        bool requireEdit = false,
        CancellationToken ct = default);

    Task<Event> UpdateAsync(
        Guid id,
        string? token,
        string? userId,
        UpdateEventCommand command,
        CancellationToken ct = default);

    Task DeleteAsync(
        Guid id,
        string? token,
        string? userId = null,
        CancellationToken ct = default);

    Task<Event> RotateTokensAsync(
        Guid id,
        string? token,
        string? userId,
        bool rotateReadToken = true,
        bool rotateEditToken = false,
        CancellationToken ct = default);

    Task<Expense> AddExpenseAsync(
        Guid eventId,
        string? token,
        string? userId,
        UpsertExpenseCommand command,
        CancellationToken ct = default);

    Task<Expense> UpdateExpenseAsync(
        Guid eventId,
        Guid expenseId,
        string? token,
        string? userId,
        UpsertExpenseCommand command,
        CancellationToken ct = default);

    Task DeleteExpenseAsync(
        Guid eventId,
        Guid expenseId,
        string? token,
        string? userId = null,
        CancellationToken ct = default);

    Task<BatchResult> AddBatchAsync(
        Guid eventId,
        string? token,
        string? userId,
        BatchAddCommand command,
        CancellationToken ct = default);

    SplitResult CalculateSettlement(Event evt);
}
