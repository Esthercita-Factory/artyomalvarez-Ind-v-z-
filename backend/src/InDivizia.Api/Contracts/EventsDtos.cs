using InDivizia.Application.Services;
using InDivizia.Domain.Entities;

namespace InDivizia.Api.Contracts;

public record CreateEventRequest(string? Name, string? Type = null, int? EstimatedPeople = null);

public record CreateEventResponse(
    Guid Id,
    string Name,
    string Type,
    int EstimatedPeople,
    DateTime CreatedAt,
    string EditToken,
    string ReadToken);

public record UpdateEventRequest(
    string? Name = null,
    string? Type = null,
    int? EstimatedPeople = null,
    List<AliasDto>? Aliases = null);

public record AliasDto(string PersonKey, string Alias);

public record EventResponse(
    Guid Id,
    string Name,
    string Type,
    int EstimatedPeople,
    DateTime CreatedAt,
    string? EditToken,
    string? ReadToken,
    List<ExpenseResponse> Expenses,
    List<AliasDto> Aliases);

public sealed class ExpenseRequest
{
    public ExpenseRequest() { }

    public ExpenseRequest(string? paidBy, string? description, Category category, decimal amount)
    {
        PaidBy = paidBy;
        Description = description;
        Category = category;
        Amount = amount;
    }

    public string? PaidBy { get; set; }
    public string? Description { get; set; }
    public Category Category { get; set; } = Category.Otros;
    public decimal Amount { get; set; }

    public Expense ToDomain()
    {
        return new Expense
        {
            PaidBy = PaidBy ?? string.Empty,
            Description = Description ?? string.Empty,
            Category = Category,
            Amount = Amount
        };
    }
}

public record ExpenseResponse(
    Guid Id,
    string PaidBy,
    string Description,
    string Category,
    decimal Amount);

public record BatchRequest(List<string>? Names = null, int? Count = null);

public record BatchResponse(int Added, int GuestCounter);

public static class EventContractMappings
{
    public static CreateEventResponse ToCreateResponse(this Event evt) =>
        new(evt.Id, evt.Name, evt.Type, evt.EstimatedPeople, evt.CreatedAt, evt.EditToken, evt.ReadToken);

    public static ExpenseResponse ToResponse(this Expense expense) =>
        new(expense.Id, expense.PaidBy, expense.Description, expense.Category.ToString(), expense.Amount);

    public static EventResponse ToEventResponse(this Event evt, bool includeEditToken) =>
        new(
            evt.Id,
            evt.Name,
            evt.Type,
            evt.EstimatedPeople,
            evt.CreatedAt,
            includeEditToken ? evt.EditToken : null,
            evt.ReadToken,
            evt.Expenses.Select(e => e.ToResponse()).ToList(),
            evt.Aliases.Select(a => new AliasDto(a.PersonKey, a.Alias)).ToList());

    public static PersonAliasInput ToApplication(this AliasDto dto) =>
        new(dto.PersonKey, dto.Alias);
}
