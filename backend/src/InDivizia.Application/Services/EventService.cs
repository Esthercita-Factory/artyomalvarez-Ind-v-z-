using System.Security.Cryptography;
using System.Text;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Domain.Entities;

namespace InDivizia.Application.Services;

public class EventService
{
    private readonly IEventRepository _repo;
    private readonly ISplitService _split;

    public EventService(IEventRepository repo, ISplitService split)
    {
        _repo = repo;
        _split = split;
    }

    // ---------- Events ----------

    public async Task<Event> CreateAsync(string? name, string? type, int? estimatedPeople, CancellationToken ct)
    {
        var trimmedName = (name ?? string.Empty).Trim();
        if (trimmedName.Length == 0)
            throw new AppException(ErrorCodes.EventNameRequired, "El nombre del evento es obligatorio.");
        if (trimmedName.Length > ValidationRules.MaxNameLength)
            throw new AppException(ErrorCodes.NameTooLong,
                $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");

        var rawType = (type ?? "Juntada").Trim();
        var canonicalType = ValidationRules.AllowedEventTypes
            .FirstOrDefault(t => t.Equals(rawType, StringComparison.OrdinalIgnoreCase))
            ?? throw new AppException(ErrorCodes.EventTypeInvalid,
                $"Tipo inválido. Permitidos: {string.Join(", ", ValidationRules.AllowedEventTypes)}.");

        int estimadas = estimatedPeople ?? 10;
        if (estimadas < ValidationRules.MinEstimatedPeople || estimadas > ValidationRules.MaxEstimatedPeople)
            throw new AppException(ErrorCodes.EstimatedPeopleInvalid,
                $"Las personas estimadas deben estar entre {ValidationRules.MinEstimatedPeople} y {ValidationRules.MaxEstimatedPeople}.");

        var evt = new Event
        {
            Id = Guid.NewGuid(),
            Name = trimmedName,
            Type = canonicalType,
            EstimatedPeople = estimadas,
            CreatedAt = DateTime.UtcNow,
            EditToken = TokenGenerator.Generate(),
            ReadToken = TokenGenerator.Generate(),
        };
        await _repo.AddAsync(evt, ct);
        await _repo.SaveChangesAsync(ct);
        return evt;
    }

    public async Task<Event> GetAsync(Guid id, string? token, bool requireEdit, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(id, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit);
        return evt;
    }

    public async Task<Event> UpdateAsync(Guid id, string? token,
        string? name, string? type, int? estimatedPeople,
        List<PersonAliasInput>? aliases, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(id, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);

        if (name is not null)
        {
            var trimmed = name.Trim();
            if (trimmed.Length == 0)
                throw new AppException(ErrorCodes.EventNameRequired, "El nombre no puede quedar vacío.");
            if (trimmed.Length > ValidationRules.MaxNameLength)
                throw new AppException(ErrorCodes.NameTooLong,
                    $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");
            evt.Name = trimmed;
        }

        if (type is not null)
        {
            var rawType = type.Trim();
            var canonicalType = ValidationRules.AllowedEventTypes
                .FirstOrDefault(t => t.Equals(rawType, StringComparison.OrdinalIgnoreCase))
                ?? throw new AppException(ErrorCodes.EventTypeInvalid,
                    $"Tipo inválido. Permitidos: {string.Join(", ", ValidationRules.AllowedEventTypes)}.");
            evt.Type = canonicalType;
        }

        if (estimatedPeople is not null)
        {
            var value = estimatedPeople.Value;
            if (value < ValidationRules.MinEstimatedPeople || value > ValidationRules.MaxEstimatedPeople)
                throw new AppException(ErrorCodes.EstimatedPeopleInvalid,
                    $"Las personas estimadas deben estar entre {ValidationRules.MinEstimatedPeople} y {ValidationRules.MaxEstimatedPeople}.");
            evt.EstimatedPeople = value;
        }

        if (aliases is not null)
        {
            evt.Aliases.Clear();
            var seenKeys = new HashSet<string>(StringComparer.Ordinal);
            foreach (var input in aliases)
            {
                var key = NameNormalizer.Normalize(input.PersonKey);
                if (key.Length == 0 || !seenKeys.Add(key)) continue;
                var alias = (input.Alias ?? string.Empty).Trim();
                if (alias.Length == 0) continue;
                if (alias.Length > ValidationRules.MaxDescriptionLength)
                    throw new AppException(ErrorCodes.DescriptionTooLong,
                        $"La llave/cuenta no puede superar {ValidationRules.MaxDescriptionLength} caracteres.");
                evt.Aliases.Add(new PersonAlias { EventId = evt.Id, PersonKey = key, Alias = alias });
            }
        }

        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return evt;
    }

    public async Task DeleteAsync(Guid id, string? token, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(id, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);
        _repo.Remove(evt);
        await _repo.SaveChangesAsync(ct);
    }

    // ---------- Expenses ----------

    public async Task<Expense> AddExpenseAsync(Guid eventId, string? token,
        string? paidBy, string? description, Category category, decimal amount, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(eventId, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);
        ValidateExpensePayload(paidBy, description, category, amount);
        ValidatePeopleLimit(evt, paidBy!);
        if (evt.Expenses.Count >= ValidationRules.MaxExpensesPerEvent)
            throw new AppException(ErrorCodes.TooManyExpenses,
                $"Un evento no puede tener más de {ValidationRules.MaxExpensesPerEvent} gastos.");

        var expense = new Expense
        {
            Id = Guid.NewGuid(),
            EventId = evt.Id,
            PaidBy = paidBy!.Trim(),
            Description = (description ?? string.Empty).Trim(),
            Category = category,
            Amount = decimal.Round(amount, ValidationRules.MaxAmountDecimals),
        };
        evt.Expenses.Add(expense);
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return expense;
    }

    public async Task<Expense> UpdateExpenseAsync(Guid eventId, Guid expenseId, string? token,
        string? paidBy, string? description, Category category, decimal amount, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(eventId, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);

        var expense = evt.Expenses.FirstOrDefault(e => e.Id == expenseId)
                      ?? throw new AppException(ErrorCodes.ExpenseNotFound, "Gasto no encontrado.", 404);

        ValidateExpensePayload(paidBy, description, category, amount);
        ValidatePeopleLimit(evt, paidBy!, currentExpenseId: expenseId);

        expense.PaidBy = paidBy!.Trim();
        expense.Description = (description ?? string.Empty).Trim();
        expense.Category = category;
        expense.Amount = decimal.Round(amount, ValidationRules.MaxAmountDecimals);

        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return expense;
    }

    public async Task DeleteExpenseAsync(Guid eventId, Guid expenseId, string? token, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(eventId, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);

        var expense = evt.Expenses.FirstOrDefault(e => e.Id == expenseId)
                      ?? throw new AppException(ErrorCodes.ExpenseNotFound, "Gasto no encontrado.", 404);
        evt.Expenses.Remove(expense);
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
    }

    public async Task<BatchResult> AddBatchAsync(Guid eventId, string? token,
        List<string>? names, int? count, CancellationToken ct)
    {
        var evt = await _repo.GetByIdAsync(eventId, ct)
                  ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);
        EnsureToken(evt, token, requireEdit: true);

        var incoming = new List<(string name, string key)>();
        var existingKeys = evt.Expenses.Select(e => NameNormalizer.Normalize(e.PaidBy))
            .ToHashSet(StringComparer.Ordinal);

        if (names is not null)
        {
            foreach (var raw in names)
            {
                var trimmed = (raw ?? string.Empty).Trim();
                if (trimmed.Length == 0) continue;
                if (trimmed.Length > ValidationRules.MaxNameLength)
                    throw new AppException(ErrorCodes.NameTooLong,
                        $"“{trimmed}” supera {ValidationRules.MaxNameLength} caracteres.");
                var key = NameNormalizer.Normalize(trimmed);
                if (existingKeys.Add(key))
                    incoming.Add((trimmed, key));
            }
        }

        if (count is not null)
        {
            if (count.Value <= 0)
                throw new AppException(ErrorCodes.BatchInvalidCount, "La cantidad debe ser positiva.");
            if (count.Value > ValidationRules.MaxPeoplePerEvent)
                throw new AppException(ErrorCodes.BatchInvalidCount,
                    $"La cantidad no puede superar {ValidationRules.MaxPeoplePerEvent}.");

            for (int i = 0; i < count.Value; i++)
            {
                string candidate;
                string key;
                do
                {
                    evt.GuestCounter++;
                    candidate = $"Invitado {evt.GuestCounter}";
                    key = NameNormalizer.Normalize(candidate);
                } while (!existingKeys.Add(key));
                incoming.Add((candidate, key));
            }
        }

        if (incoming.Count == 0)
            throw new AppException(ErrorCodes.BatchEmpty,
                "No hay nombres nuevos para agregar.");

        foreach (var (name, _) in incoming)
        {
            if (evt.Expenses.Count >= ValidationRules.MaxExpensesPerEvent)
                throw new AppException(ErrorCodes.TooManyExpenses,
                    $"Un evento no puede tener más de {ValidationRules.MaxExpensesPerEvent} gastos.");
            evt.Expenses.Add(new Expense
            {
                Id = Guid.NewGuid(),
                EventId = evt.Id,
                PaidBy = name,
                Description = "No compró",
                Category = Category.Otros,
                Amount = 0m,
            });
        }

        var distinctPeople = evt.Expenses.Select(e => NameNormalizer.Normalize(e.PaidBy))
            .Distinct().Count();
        if (distinctPeople > ValidationRules.MaxPeoplePerEvent)
            throw new AppException(ErrorCodes.TooManyPeople,
                $"Un evento no puede tener más de {ValidationRules.MaxPeoplePerEvent} personas.");

        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return new BatchResult(incoming.Count, evt.GuestCounter);
    }

    public SplitResult CalculateSettlement(Event evt) =>
        _split.CalculateSplit(evt.Expenses.ToList());

    // ---------- Helpers ----------

    public static bool IsEditToken(Event evt, string? token) =>
        !string.IsNullOrWhiteSpace(token) && FixedTimeEquals(evt.EditToken, token);

    public static void EnsureToken(Event evt, string? token, bool requireEdit)
    {
        if (string.IsNullOrWhiteSpace(token))
            throw new AppException(ErrorCodes.TokenMissing,
                "Falta el header X-Event-Token.", 401);

        var matchEdit = FixedTimeEquals(evt.EditToken, token);
        var matchRead = FixedTimeEquals(evt.ReadToken, token);

        if (requireEdit && !matchEdit)
            throw new AppException(ErrorCodes.TokenInvalid,
                "Se requiere el token de edición.", 403);

        if (!requireEdit && !matchEdit && !matchRead)
            throw new AppException(ErrorCodes.TokenInvalid,
                "Token inválido.", 403);
    }

    private static bool FixedTimeEquals(string a, string b)
    {
        if (a.Length != b.Length) return false;
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(a), Encoding.UTF8.GetBytes(b));
    }

    private static void ValidateExpensePayload(string? paidBy, string? description, Category category, decimal amount)
    {
        var trimmed = (paidBy ?? string.Empty).Trim();
        if (trimmed.Length == 0)
            throw new AppException(ErrorCodes.ExpensePaidByRequired, "El campo 'paidBy' es obligatorio.");
        if (trimmed.Length > ValidationRules.MaxNameLength)
            throw new AppException(ErrorCodes.NameTooLong,
                $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");
        if ((description ?? string.Empty).Length > ValidationRules.MaxDescriptionLength)
            throw new AppException(ErrorCodes.DescriptionTooLong,
                $"La descripción no puede superar {ValidationRules.MaxDescriptionLength} caracteres.");
        if (!Enum.IsDefined(category))
            throw new AppException(ErrorCodes.CategoryInvalid, "La categoría del gasto no es válida.");
        if (amount < 0)
            throw new AppException(ErrorCodes.AmountNegative, "El monto no puede ser negativo.");
        if (amount > ValidationRules.MaxAmount)
            throw new AppException(ErrorCodes.AmountTooLarge,
                $"El monto no puede superar {ValidationRules.MaxAmount:N0}.");
        if (decimal.Round(amount, ValidationRules.MaxAmountDecimals) != amount)
            throw new AppException(ErrorCodes.AmountInvalidDecimals,
                "El monto puede tener como máximo dos decimales.");
    }

    private static void ValidatePeopleLimit(Event evt, string paidBy, Guid? currentExpenseId = null)
    {
        var key = NameNormalizer.Normalize(paidBy);
        var keys = evt.Expenses
            .Where(e => currentExpenseId is null || e.Id != currentExpenseId.Value)
            .Select(e => NameNormalizer.Normalize(e.PaidBy))
            .ToHashSet(StringComparer.Ordinal);
        if (!keys.Contains(key) && keys.Count >= ValidationRules.MaxPeoplePerEvent)
            throw new AppException(ErrorCodes.TooManyPeople,
                $"Un evento no puede tener más de {ValidationRules.MaxPeoplePerEvent} personas.");
    }
}

public record PersonAliasInput(string PersonKey, string Alias);
public record BatchResult(int Added, int GuestCounter);
