using InDivizia.Application.Common;
using InDivizia.Application.Models;
using InDivizia.Domain.Entities;

namespace InDivizia.Api.Contracts;

public sealed record CreateEventRequest(
    string? Name,
    string? Type,
    int? EstimatedPeople,
    string? Mode = null);

public sealed record CreateEventResponse(
    Guid Id,
    string Name,
    string Type,
    int EstimatedPeople,
    DateTime CreatedAt,
    string EditToken,
    string ReadToken,
    string Mode = "massive",
    string? OwnerUserId = null);

public sealed record UpdateEventRequest(
    string? Name = null,
    string? Type = null,
    int? EstimatedPeople = null,
    List<AliasDto>? Aliases = null,
    string? Mode = null);

public sealed record AliasDto(string PersonKey, string Alias);

public sealed record EventResponse(
    Guid Id,
    string Name,
    string Type,
    int EstimatedPeople,
    DateTime CreatedAt,
    string? EditToken,
    string? ReadToken,
    List<ExpenseResponse> Expenses,
    List<AliasDto> Aliases,
    string Mode = "massive",
    string? OwnerUserId = null,
    DateTime? UpdatedAt = null);

public sealed record EventSummaryResponse(
    Guid Id,
    string Name,
    string Type,
    string Mode,
    int EstimatedPeople,
    decimal TotalAmount,
    int ExpensesCount,
    int PeopleCount,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    string ReadToken,
    string EditToken);

public sealed class ExpenseRequest
{
    public ExpenseRequest() { }

    public ExpenseRequest(
        string? paidBy,
        string? description,
        Category category,
        decimal amount,
        string? receiptPath = null)
    {
        PaidBy = paidBy;
        Description = description;
        Category = category;
        Amount = amount;
        ReceiptPath = receiptPath;
    }

    public string? PaidBy { get; init; }
    public string? Description { get; init; }
    public Category Category { get; init; }
    public decimal Amount { get; init; }
    public string? ReceiptPath { get; init; }
}

public sealed record ExpenseResponse(
    Guid Id,
    string PaidBy,
    string Description,
    string Category,
    decimal Amount,
    string? ReceiptPath = null,
    DateTime? CreatedAt = null);

public sealed record BatchRequest(List<string>? Names = null, int? Count = null);

public sealed record BatchResponse(int Added, int GuestCounter);

public sealed record RotateTokensRequest(bool RotateReadToken = true, bool RotateEditToken = false);

public sealed record RotateTokensResponse(Guid Id, string EditToken, string ReadToken);

public static class EventContractMappings
{
    public static Expense ToDomain(this ExpenseRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        return new Expense
        {
            PaidBy = request.PaidBy ?? string.Empty,
            Description = request.Description ?? string.Empty,
            Category = request.Category,
            Amount = request.Amount,
            ReceiptPath = request.ReceiptPath,
        };
    }

    public static CreateEventResponse ToCreateResponse(this Event evt) =>
        new(
            evt.Id,
            evt.Name,
            evt.Type,
            evt.EstimatedPeople,
            evt.CreatedAt,
            evt.EditToken,
            evt.ReadToken,
            evt.Mode,
            evt.OwnerUserId);

    public static EventResponse ToResponse(this Event evt, bool includeEditToken) =>
        new(
            evt.Id,
            evt.Name,
            evt.Type,
            evt.EstimatedPeople,
            evt.CreatedAt,
            includeEditToken ? evt.EditToken : null,
            evt.ReadToken,
            evt.Expenses
                .OrderBy(x => x.CreatedAt)
                .ThenBy(x => x.Id)
                .Select(ToResponse)
                .ToList(),
            evt.Aliases
                .OrderBy(x => x.PersonKey, StringComparer.Ordinal)
                .Select(a => new AliasDto(a.PersonKey, a.Alias))
                .ToList(),
            evt.Mode,
            evt.OwnerUserId,
            evt.UpdatedAt);

    public static EventSummaryResponse ToSummaryResponse(this Event evt) =>
        new(
            evt.Id,
            evt.Name,
            evt.Type,
            evt.Mode,
            evt.EstimatedPeople,
            evt.Expenses.Sum(x => x.Amount),
            evt.Expenses.Count,
            evt.Expenses
                .Select(x => NameNormalizer.Normalize(x.PaidBy))
                .Where(k => k.Length > 0)
                .Distinct(StringComparer.Ordinal)
                .Count(),
            evt.CreatedAt,
            evt.UpdatedAt,
            evt.ReadToken,
            evt.EditToken);

    public static ExpenseResponse ToResponse(this Expense expense) =>
        new(
            expense.Id,
            expense.PaidBy,
            expense.Description,
            expense.Category.ToString(),
            expense.Amount,
            expense.ReceiptPath,
            expense.CreatedAt);

    public static BatchResponse ToResponse(this BatchResult batch) =>
        new(batch.Added, batch.GuestCounter);
}
