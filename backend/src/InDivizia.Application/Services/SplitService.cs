using System.Numerics;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using InDivizia.Domain.Entities;

namespace InDivizia.Application.Services;

public class SplitService : ISplitService
{
    public const int MaxExpenses = ValidationRules.MaxExpensesPerEvent;
    public const int MaxPeople = ValidationRules.MaxPeoplePerEvent;
    public const int MaxNameLength = ValidationRules.MaxNameLength;
    public const int MaxDescriptionLength = ValidationRules.MaxDescriptionLength;
    public const decimal MaxAmount = ValidationRules.MaxAmount;
    public const int ExactOptimizationThreshold = 16;

    public SplitResult CalculateSplit(IReadOnlyList<Expense> expenses)
    {
        ArgumentNullException.ThrowIfNull(expenses);

        if (expenses.Count == 0)
        {
            throw new AppException(
                ErrorCodes.ExpenseListEmpty,
                "Debe existir al menos un gasto.");
        }

        if (expenses.Count > MaxExpenses)
        {
            throw new AppException(
                ErrorCodes.TooManyExpenses,
                $"No se pueden procesar más de {MaxExpenses} gastos por cálculo.");
        }

        foreach (var expense in expenses)
        {
            if (expense is null)
            {
                throw new AppException(
                    ErrorCodes.SplitValidationError,
                    "La lista no puede contener gastos nulos.");
            }

            string normalizedName = NormalizeDisplayName(expense.PaidBy);
            if (string.IsNullOrEmpty(normalizedName))
            {
                throw new AppException(
                    ErrorCodes.ExpensePaidByRequired,
                    "Todos los gastos deben indicar quién pagó.");
            }

            if (normalizedName.Length > MaxNameLength)
            {
                throw new AppException(
                    ErrorCodes.NameTooLong,
                    $"Los nombres no pueden superar los {MaxNameLength} caracteres.");
            }

            if (expense.Description is not null && expense.Description.Length > MaxDescriptionLength)
            {
                throw new AppException(
                    ErrorCodes.DescriptionTooLong,
                    $"Las descripciones no pueden superar los {MaxDescriptionLength} caracteres.");
            }

            if (!Enum.IsDefined(expense.Category))
            {
                throw new AppException(
                    ErrorCodes.CategoryInvalid,
                    "La categoría del gasto no es válida.");
            }

            if (expense.Amount < 0)
            {
                throw new AppException(
                    ErrorCodes.AmountNegative,
                    "Los montos no pueden ser negativos.");
            }

            if (expense.Amount > MaxAmount)
            {
                throw new AppException(
                    ErrorCodes.AmountTooLarge,
                    $"Los montos no pueden superar {MaxAmount:N0}.");
            }

            if (decimal.Round(expense.Amount, ValidationRules.MaxAmountDecimals) != expense.Amount)
            {
                throw new AppException(
                    ErrorCodes.AmountInvalidDecimals,
                    "Los montos pueden tener como máximo dos decimales.");
            }
        }

        decimal total = expenses.Sum(expense => expense.Amount);
        var gastosAgrupados = expenses
            .GroupBy(expense => NameNormalizer.Normalize(expense.PaidBy), StringComparer.Ordinal)
            .Select(grupo => new
            {
                Key = grupo.Key,
                DisplayName = NormalizeDisplayName(grupo.First().PaidBy),
                Expenses = grupo
            })
            .OrderBy(grupo => grupo.DisplayName, StringComparer.OrdinalIgnoreCase)
            .ToList();

        int cantidadPersonas = gastosAgrupados.Count;
        if (cantidadPersonas > MaxPeople)
        {
            throw new AppException(
                ErrorCodes.TooManyPeople,
                $"No se pueden procesar más de {MaxPeople} personas por cálculo.");
        }

        // Cuando el total no se puede dividir en centavos iguales, el sobrante se
        // distribuye de a un centavo para que las cuotas sumen exactamente el total.
        decimal cuotaBase = Math.Floor(total / cantidadPersonas * 100) / 100;
        int centavosRestantes = (int)decimal.Round(
            (total - cuotaBase * cantidadPersonas) * 100,
            0,
            MidpointRounding.AwayFromZero);

        List<PersonSummary> resumenes = gastosAgrupados
            .Select((grupo, indice) =>
            {
                decimal fairShare = cuotaBase + (indice < centavosRestantes ? 0.01m : 0m);
                decimal totalPaid = grupo.Expenses.Sum(gasto => gasto.Amount);

                return new PersonSummary
                {
                    Name = grupo.DisplayName,
                    TotalPaid = totalPaid,
                    FairShare = fairShare,
                    Balance = totalPaid - fairShare
                };
            })
            .ToList();

        List<Transfer> transferencias = BuildTransfers(resumenes)
            .OrderBy(t => t.From, StringComparer.OrdinalIgnoreCase)
            .ThenBy(t => t.To, StringComparer.OrdinalIgnoreCase)
            .ThenBy(t => t.Amount)
            .ToList();

        return new SplitResult
        {
            Total = total,
            People = resumenes,
            Transfers = transferencias
        };
    }

    private static string NormalizeDisplayName(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return string.Empty;
        }

        return string.Join(' ', name.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries));
    }

    private static List<Transfer> BuildTransfers(IReadOnlyList<PersonSummary> resumenes)
    {
        var remaining = resumenes
            .Where(persona => persona.Balance != 0)
            .Select(persona => new BalanceAccount(
                persona.Name,
                (long)decimal.Round(persona.Balance * 100m, 0, MidpointRounding.AwayFromZero)))
            .Where(account => account.Cents != 0)
            .ToList();

        var transfers = new List<Transfer>();

        // 1. Cancelación exacta de pares opuestos (-x contra +x): siempre es óptima.
        for (int i = 0; i < remaining.Count; i++)
        {
            if (remaining[i].Cents >= 0)
            {
                continue;
            }

            int matchIndex = -1;
            for (int j = 0; j < remaining.Count; j++)
            {
                if (remaining[j].Cents == -remaining[i].Cents)
                {
                    matchIndex = j;
                    break;
                }
            }

            if (matchIndex >= 0)
            {
                long amountCents = -remaining[i].Cents;
                transfers.Add(new Transfer
                {
                    From = remaining[i].Name,
                    To = remaining[matchIndex].Name,
                    Amount = amountCents / 100m
                });

                int first = Math.Max(i, matchIndex);
                int second = Math.Min(i, matchIndex);
                remaining.RemoveAt(first);
                remaining.RemoveAt(second);
                i = second - 1;
            }
        }

        if (remaining.Count == 0)
        {
            return transfers;
        }

        // 2. Programación dinámica sobre subconjuntos para grupos pequeños (mínimo exacto).
        if (remaining.Count <= ExactOptimizationThreshold)
        {
            foreach (var subset in PartitionZeroSumSubsets(remaining))
            {
                SettleGreedy(subset, transfers);
            }
        }
        else
        {
            // 3. Respaldo voraz para grupos grandes (> 16 cuentas con saldo no nulo).
            SettleGreedy(remaining, transfers);
        }

        return transfers;
    }

    private static List<List<BalanceAccount>> PartitionZeroSumSubsets(List<BalanceAccount> accounts)
    {
        int n = accounts.Count;
        int totalMasks = 1 << n;
        int fullMask = totalMasks - 1;

        var sums = new long[totalMasks];
        for (int mask = 1; mask <= fullMask; mask++)
        {
            int lsb = mask & -mask;
            int bit = BitOperations.TrailingZeroCount((uint)lsb);
            sums[mask] = sums[mask ^ lsb] + accounts[bit].Cents;
        }

        var dp = new int[totalMasks];
        var prevBit = new byte[totalMasks];

        for (int mask = 1; mask <= fullMask; mask++)
        {
            int best = -1;
            byte chosen = 0;

            for (int bit = 0; bit < n; bit++)
            {
                int flag = 1 << bit;
                if ((mask & flag) == 0)
                {
                    continue;
                }

                int candidate = dp[mask ^ flag];
                if (candidate > best)
                {
                    best = candidate;
                    chosen = (byte)bit;
                }
            }

            prevBit[mask] = chosen;
            dp[mask] = best + (sums[mask] == 0 ? 1 : 0);
        }

        var subsets = new List<List<BalanceAccount>>();
        var current = new List<BalanceAccount>();
        int cursor = fullMask;

        while (cursor > 0)
        {
            int bit = prevBit[cursor];
            current.Add(accounts[bit]);
            cursor ^= 1 << bit;

            if (sums[cursor] == 0)
            {
                subsets.Add(current);
                current = new List<BalanceAccount>();
            }
        }

        return subsets;
    }

    private static void SettleGreedy(IReadOnlyList<BalanceAccount> accounts, List<Transfer> transfers)
    {
        var deudores = accounts
            .Where(account => account.Cents < 0)
            .OrderBy(account => account.Cents)
            .ThenBy(account => account.Name, StringComparer.OrdinalIgnoreCase)
            .Select(account => new SettlementAccount(account.Name, -account.Cents))
            .ToList();

        var acreedores = accounts
            .Where(account => account.Cents > 0)
            .OrderByDescending(account => account.Cents)
            .ThenBy(account => account.Name, StringComparer.OrdinalIgnoreCase)
            .Select(account => new SettlementAccount(account.Name, account.Cents))
            .ToList();

        int indiceDeudor = 0;
        int indiceAcreedor = 0;

        while (indiceDeudor < deudores.Count && indiceAcreedor < acreedores.Count)
        {
            var deudor = deudores[indiceDeudor];
            var acreedor = acreedores[indiceAcreedor];
            long montoCents = Math.Min(deudor.RemainingCents, acreedor.RemainingCents);

            transfers.Add(new Transfer
            {
                From = deudor.Name,
                To = acreedor.Name,
                Amount = montoCents / 100m
            });

            deudor.RemainingCents -= montoCents;
            acreedor.RemainingCents -= montoCents;

            if (deudor.RemainingCents == 0)
            {
                indiceDeudor++;
            }

            if (acreedor.RemainingCents == 0)
            {
                indiceAcreedor++;
            }
        }
    }

    private readonly record struct BalanceAccount(string Name, long Cents);

    private sealed class SettlementAccount
    {
        public SettlementAccount(string name, long remainingCents)
        {
            Name = name;
            RemainingCents = remainingCents;
        }

        public string Name { get; }
        public long RemainingCents { get; set; }
    }
}
