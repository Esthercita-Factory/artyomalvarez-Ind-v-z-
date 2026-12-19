using InDivizia.Domain.Entities;

namespace InDivizia.Application.Models;

public sealed record PersonAliasInput(string PersonKey, string Alias);

public sealed record CreateEventCommand(
    string? Name,
    string? Type,
    int? EstimatedPeople,
    string? Mode = null,
    string? OwnerUserId = null);

public sealed record UpdateEventCommand(
    string? Name = null,
    string? Type = null,
    int? EstimatedPeople = null,
    string? Mode = null,
    List<PersonAliasInput>? Aliases = null);

public sealed record UpsertExpenseCommand(
    string? PaidBy,
    string? Description,
    Category Category,
    decimal Amount,
    string? ReceiptPath = null);

public sealed record BatchAddCommand(
    List<string>? Names = null,
    int? Count = null);

public sealed record BatchResult(int Added, int GuestCounter);

public sealed record EventAccessResult(Event Event, bool CanEdit);
