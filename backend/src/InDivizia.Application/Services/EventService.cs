using System.Security.Cryptography;
using System.Text;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Application.Models;
using InDivizia.Domain.Entities;

namespace InDivizia.Application.Services;

public class EventService : IEventService
{
    private readonly IEventRepository _repo;
    private readonly ISplitService _split;

    public EventService(IEventRepository repo, ISplitService split)
    {
        _repo = repo;
        _split = split;
    }

    // ---------- Events ----------

    public async Task<Event> CreateAsync(CreateEventCommand command, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var trimmedName = (command.Name ?? string.Empty).Trim();
        if (trimmedName.Length == 0)
            throw new AppException(ErrorCodes.EventNameRequired, "El nombre del evento es obligatorio.");
        if (trimmedName.Length > ValidationRules.MaxNameLength)
            throw new AppException(
                ErrorCodes.NameTooLong,
                $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");

        var tipo = NormalizeEventType(command.Type ?? "Juntada");
        var mode = NormalizeEventMode(command.Mode ?? "massive");

        int estimadas = command.EstimatedPeople ?? 10;
        if (estimadas < ValidationRules.MinEstimatedPeople || estimadas > ValidationRules.MaxEstimatedPeople)
            throw new AppException(
                ErrorCodes.EstimatedPeopleInvalid,
                $"Las personas estimadas deben estar entre {ValidationRules.MinEstimatedPeople} y {ValidationRules.MaxEstimatedPeople}.");

        string? ownerUserId = NormalizeOwnerUserId(command.OwnerUserId);
        var now = DateTime.UtcNow;

        var evt = new Event
        {
            Id = Guid.NewGuid(),
            OwnerUserId = ownerUserId,
            Name = trimmedName,
            Type = tipo,
            Mode = mode,
            EstimatedPeople = estimadas,
            CreatedAt = now,
            UpdatedAt = now,
            EditToken = TokenGenerator.Generate(),
            ReadToken = TokenGenerator.Generate(),
        };

        await _repo.AddAsync(evt, ct);
        await _repo.SaveChangesAsync(ct);
        return evt;
    }

    public async Task<IReadOnlyList<Event>> ListOwnedAsync(
        string ownerUserId,
        int limit = ValidationRules.DefaultListLimit,
        CancellationToken ct = default)
    {
        var normalizedOwner = NormalizeOwnerUserId(ownerUserId);
        if (string.IsNullOrEmpty(normalizedOwner))
            throw new AppException(ErrorCodes.UnauthorizedUser, "Se requiere un usuario autenticado.", 401);

        int boundedLimit = Math.Clamp(limit, 1, ValidationRules.MaxListLimit);
        return await _repo.ListByOwnerAsync(normalizedOwner, boundedLimit, ct);
    }

    public async Task<EventAccessResult> GetAsync(
        Guid id,
        string? token,
        string? userId = null,
        bool requireEdit = false,
        CancellationToken ct = default)
    {
        var evt = await GetRequiredEventAsync(id, ct);
        bool canEdit = EnsureAccess(evt, token, userId, requireEdit);
        return new EventAccessResult(evt, canEdit);
    }

    public async Task<Event> UpdateAsync(
        Guid id,
        string? token,
        string? userId,
        UpdateEventCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var evt = await GetRequiredEventAsync(id, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);

        if (command.Name is not null)
        {
            var trimmed = command.Name.Trim();
            if (trimmed.Length == 0)
                throw new AppException(ErrorCodes.EventNameRequired, "El nombre no puede quedar vacío.");
            if (trimmed.Length > ValidationRules.MaxNameLength)
                throw new AppException(
                    ErrorCodes.NameTooLong,
                    $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");
            evt.Name = trimmed;
        }

        if (command.Type is not null)
        {
            evt.Type = NormalizeEventType(command.Type);
        }

        if (command.Mode is not null)
        {
            evt.Mode = NormalizeEventMode(command.Mode);
        }

        if (command.EstimatedPeople is not null)
        {
            var value = command.EstimatedPeople.Value;
            if (value < ValidationRules.MinEstimatedPeople || value > ValidationRules.MaxEstimatedPeople)
                throw new AppException(
                    ErrorCodes.EstimatedPeopleInvalid,
                    $"Las personas estimadas deben estar entre {ValidationRules.MinEstimatedPeople} y {ValidationRules.MaxEstimatedPeople}.");
            evt.EstimatedPeople = value;
        }

        if (command.Aliases is not null)
        {
            evt.Aliases.Clear();
            foreach (var input in command.Aliases)
            {
                var key = NameNormalizer.Normalize(input.PersonKey);
                if (key.Length == 0) continue;
                var alias = (input.Alias ?? string.Empty).Trim();
                if (alias.Length == 0) continue;
                if (alias.Length > ValidationRules.MaxDescriptionLength)
                    throw new AppException(
                        ErrorCodes.DescriptionTooLong,
                        $"La llave/cuenta no puede superar {ValidationRules.MaxDescriptionLength} caracteres.");
                evt.Aliases.Add(new PersonAlias { EventId = evt.Id, PersonKey = key, Alias = alias });
            }
        }

        evt.UpdatedAt = DateTime.UtcNow;
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return evt;
    }

    public async Task DeleteAsync(
        Guid id,
        string? token,
        string? userId = null,
        CancellationToken ct = default)
    {
        var evt = await GetRequiredEventAsync(id, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);
        _repo.Remove(evt);
        await _repo.SaveChangesAsync(ct);
    }

    // ---------- Expenses ----------

    public async Task<Expense> AddExpenseAsync(
        Guid eventId,
        string? token,
        string? userId,
        UpsertExpenseCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var evt = await GetRequiredEventAsync(eventId, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);

        ValidateExpensePayload(command);
        ValidatePeopleLimit(evt, command.PaidBy!);

        if (evt.Expenses.Count >= ValidationRules.MaxExpensesPerEvent)
            throw new AppException(
                ErrorCodes.TooManyExpenses,
                $"Un evento no puede tener más de {ValidationRules.MaxExpensesPerEvent} gastos.");

        var now = DateTime.UtcNow;
        var expense = new Expense
        {
            Id = Guid.NewGuid(),
            EventId = evt.Id,
            PaidBy = command.PaidBy!.Trim(),
            Description = (command.Description ?? string.Empty).Trim(),
            Category = command.Category,
            Amount = decimal.Round(command.Amount, 2),
            ReceiptPath = NormalizeReceiptPath(command.ReceiptPath),
            CreatedAt = now,
        };

        evt.Expenses.Add(expense);
        evt.UpdatedAt = now;
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return expense;
    }

    public async Task<Expense> UpdateExpenseAsync(
        Guid eventId,
        Guid expenseId,
        string? token,
        string? userId,
        UpsertExpenseCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var evt = await GetRequiredEventAsync(eventId, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);

        var expense = evt.Expenses.FirstOrDefault(e => e.Id == expenseId)
                      ?? throw new AppException(ErrorCodes.ExpenseNotFound, "Gasto no encontrado.", 404);

        ValidateExpensePayload(command);
        ValidatePeopleLimit(evt, command.PaidBy!, currentExpenseId: expenseId);

        expense.PaidBy = command.PaidBy!.Trim();
        expense.Description = (command.Description ?? string.Empty).Trim();
        expense.Category = command.Category;
        expense.Amount = decimal.Round(command.Amount, 2);
        if (command.ReceiptPath is not null)
        {
            expense.ReceiptPath = NormalizeReceiptPath(command.ReceiptPath);
        }

        evt.UpdatedAt = DateTime.UtcNow;
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return expense;
    }

    public async Task DeleteExpenseAsync(
        Guid eventId,
        Guid expenseId,
        string? token,
        string? userId = null,
        CancellationToken ct = default)
    {
        var evt = await GetRequiredEventAsync(eventId, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);

        var expense = evt.Expenses.FirstOrDefault(e => e.Id == expenseId)
                      ?? throw new AppException(ErrorCodes.ExpenseNotFound, "Gasto no encontrado.", 404);

        evt.Expenses.Remove(expense);
        evt.UpdatedAt = DateTime.UtcNow;
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
    }

    public async Task<BatchResult> AddBatchAsync(
        Guid eventId,
        string? token,
        string? userId,
        BatchAddCommand command,
        CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(command);

        var evt = await GetRequiredEventAsync(eventId, ct);
        EnsureAccess(evt, token, userId, requireEdit: true);

        var incoming = new List<(string name, string key)>();
        var existingKeys = evt.Expenses
            .Select(e => NameNormalizer.Normalize(e.PaidBy))
            .ToHashSet(StringComparer.Ordinal);

        if (command.Names is not null)
        {
            foreach (var raw in command.Names)
            {
                var trimmed = (raw ?? string.Empty).Trim();
                if (trimmed.Length == 0) continue;
                if (trimmed.Length > ValidationRules.MaxNameLength)
                    throw new AppException(
                        ErrorCodes.NameTooLong,
                        $"“{trimmed}” supera {ValidationRules.MaxNameLength} caracteres.");
                var key = NameNormalizer.Normalize(trimmed);
                if (existingKeys.Add(key))
                    incoming.Add((trimmed, key));
            }
        }

        if (command.Count is not null)
        {
            if (command.Count.Value <= 0)
                throw new AppException(ErrorCodes.BatchInvalidCount, "La cantidad debe ser positiva.");
            if (command.Count.Value > ValidationRules.MaxPeoplePerEvent)
                throw new AppException(
                    ErrorCodes.BatchInvalidCount,
                    $"La cantidad no puede superar {ValidationRules.MaxPeoplePerEvent}.");

            for (int i = 0; i < command.Count.Value; i++)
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
            throw new AppException(
                ErrorCodes.BatchEmpty,
                "No hay nombres nuevos para agregar.");

        var baseTimestamp = DateTime.UtcNow;
        for (int i = 0; i < incoming.Count; i++)
        {
            if (evt.Expenses.Count >= ValidationRules.MaxExpensesPerEvent)
                throw new AppException(
                    ErrorCodes.TooManyExpenses,
                    $"Un evento no puede tener más de {ValidationRules.MaxExpensesPerEvent} gastos.");

            evt.Expenses.Add(new Expense
            {
                Id = Guid.NewGuid(),
                EventId = evt.Id,
                PaidBy = incoming[i].name,
                Description = "No compró",
                Category = Category.Otros,
                Amount = 0m,
                CreatedAt = baseTimestamp.AddTicks(i),
            });
        }

        var distinctPeople = evt.Expenses
            .Select(e => NameNormalizer.Normalize(e.PaidBy))
            .Distinct()
            .Count();
        if (distinctPeople > ValidationRules.MaxPeoplePerEvent)
            throw new AppException(
                ErrorCodes.TooManyPeople,
                $"Un evento no puede tener más de {ValidationRules.MaxPeoplePerEvent} personas.");

        evt.UpdatedAt = DateTime.UtcNow;
        _repo.Update(evt);
        await _repo.SaveChangesAsync(ct);
        return new BatchResult(incoming.Count, evt.GuestCounter);
    }

    public SplitResult CalculateSettlement(Event evt)
    {
        ArgumentNullException.ThrowIfNull(evt);
        return _split.CalculateSplit(evt.Expenses.ToList());
    }

    // ---------- Helpers ----------

    public static bool EnsureAccess(Event evt, string? token, string? userId, bool requireEdit)
    {
        bool isOwner = !string.IsNullOrWhiteSpace(userId)
                       && !string.IsNullOrWhiteSpace(evt.OwnerUserId)
                       && string.Equals(evt.OwnerUserId, userId.Trim(), StringComparison.Ordinal);

        if (isOwner)
            return true;

        EnsureToken(evt, token, requireEdit);
        return FixedTimeEquals(evt.EditToken, token!);
    }

    public static void EnsureToken(Event evt, string? token, bool requireEdit)
    {
        if (string.IsNullOrWhiteSpace(token))
            throw new AppException(
                ErrorCodes.TokenMissing,
                "Falta el header X-Event-Token.",
                401);

        var matchEdit = FixedTimeEquals(evt.EditToken, token);
        var matchRead = FixedTimeEquals(evt.ReadToken, token);

        if (requireEdit && !matchEdit)
            throw new AppException(
                ErrorCodes.TokenInvalid,
                "Se requiere el token de edición.",
                403);

        if (!requireEdit && !matchEdit && !matchRead)
            throw new AppException(
                ErrorCodes.TokenInvalid,
                "Token inválido.",
                403);
    }

    private async Task<Event> GetRequiredEventAsync(Guid id, CancellationToken ct) =>
        await _repo.GetByIdAsync(id, ct)
        ?? throw new AppException(ErrorCodes.EventNotFound, "Evento no encontrado.", 404);

    private static bool FixedTimeEquals(string a, string b)
    {
        if (a.Length != b.Length) return false;
        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(a),
            Encoding.UTF8.GetBytes(b));
    }

    private static string NormalizeEventType(string rawType)
    {
        var trimmed = rawType.Trim();
        var match = ValidationRules.AllowedEventTypes.FirstOrDefault(
            allowed => allowed.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
        if (match is null)
            throw new AppException(
                ErrorCodes.EventTypeInvalid,
                $"Tipo inválido. Permitidos: {string.Join(", ", ValidationRules.AllowedEventTypes)}.");
        return match;
    }

    private static string NormalizeEventMode(string rawMode)
    {
        var trimmed = rawMode.Trim();
        var match = ValidationRules.AllowedEventModes.FirstOrDefault(
            allowed => allowed.Equals(trimmed, StringComparison.OrdinalIgnoreCase));
        if (match is null)
            throw new AppException(
                ErrorCodes.EventModeInvalid,
                $"Modo inválido. Permitidos: {string.Join(", ", ValidationRules.AllowedEventModes)}.");
        return match;
    }

    private static string? NormalizeOwnerUserId(string? ownerUserId)
    {
        if (string.IsNullOrWhiteSpace(ownerUserId))
            return null;

        var trimmed = ownerUserId.Trim();
        if (trimmed.Length > ValidationRules.MaxOwnerUserIdLength)
            throw new AppException(
                ErrorCodes.UnauthorizedUser,
                "El identificador de usuario supera la longitud permitida.",
                400);

        return trimmed;
    }

    private static string? NormalizeReceiptPath(string? receiptPath)
    {
        if (string.IsNullOrWhiteSpace(receiptPath))
            return null;

        var trimmed = receiptPath.Trim();
        if (trimmed.Length > ValidationRules.MaxReceiptPathLength)
            throw new AppException(
                ErrorCodes.ReceiptPathTooLong,
                $"La ruta del comprobante no puede superar {ValidationRules.MaxReceiptPathLength} caracteres.");

        if (trimmed.Contains("..", StringComparison.Ordinal) ||
            trimmed.Any(char.IsControl))
            throw new AppException(
                ErrorCodes.SplitValidationError,
                "La ruta del comprobante contiene caracteres no permitidos.");

        return trimmed;
    }

    private static void ValidateExpensePayload(UpsertExpenseCommand command)
    {
        if (string.IsNullOrWhiteSpace(command.PaidBy))
            throw new AppException(ErrorCodes.ExpensePaidByRequired, "El campo 'paidBy' es obligatorio.");
        if (command.PaidBy.Trim().Length > ValidationRules.MaxNameLength)
            throw new AppException(
                ErrorCodes.NameTooLong,
                $"El nombre no puede superar {ValidationRules.MaxNameLength} caracteres.");
        if ((command.Description ?? string.Empty).Length > ValidationRules.MaxDescriptionLength)
            throw new AppException(
                ErrorCodes.DescriptionTooLong,
                $"La descripción no puede superar {ValidationRules.MaxDescriptionLength} caracteres.");
        if (!Enum.IsDefined(command.Category))
            throw new AppException(ErrorCodes.CategoryInvalid, "La categoría del gasto no es válida.");
        if (command.Amount < 0)
            throw new AppException(ErrorCodes.AmountNegative, "El monto no puede ser negativo.");
        if (command.Amount > ValidationRules.MaxAmount)
            throw new AppException(
                ErrorCodes.AmountTooLarge,
                $"El monto no puede superar {ValidationRules.MaxAmount:N0}.");
        if (decimal.Round(command.Amount, ValidationRules.MaxAmountDecimals) != command.Amount)
            throw new AppException(
                ErrorCodes.AmountInvalidDecimals,
                "El monto puede tener como máximo dos decimales.");

        _ = NormalizeReceiptPath(command.ReceiptPath);
    }

    private static void ValidatePeopleLimit(Event evt, string paidBy, Guid? currentExpenseId = null)
    {
        var key = NameNormalizer.Normalize(paidBy);
        var keys = evt.Expenses
            .Where(e => currentExpenseId is null || e.Id != currentExpenseId.Value)
            .Select(e => NameNormalizer.Normalize(e.PaidBy))
            .ToHashSet(StringComparer.Ordinal);
        if (!keys.Contains(key) && keys.Count >= ValidationRules.MaxPeoplePerEvent)
            throw new AppException(
                ErrorCodes.TooManyPeople,
                $"Un evento no puede tener más de {ValidationRules.MaxPeoplePerEvent} personas.");
    }
}
