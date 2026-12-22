using InDivizia.Application.Common;
using InDivizia.Application.Services;
using InDivizia.Domain.Entities;

namespace InDivizia.Tests;

public class SplitServiceTests
{
    private readonly SplitService _service = new();

    [Fact]
    public void CalculateSplit_WithNullList_ThrowsArgumentNullException()
    {
        Assert.Throws<ArgumentNullException>(() => _service.CalculateSplit(null!));
    }

    [Fact]
    public void CalculateSplit_WithEmptyList_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([]));
        Assert.Equal(ErrorCodes.ExpenseListEmpty, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithNullExpenseItem_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([null!]));
        Assert.Equal(ErrorCodes.SplitValidationError, ex.Code);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void CalculateSplit_WithBlankPaidBy_ThrowsAppException(string paidBy)
    {
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([Expense(paidBy, 10m)]));
        Assert.Equal(ErrorCodes.ExpensePaidByRequired, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithNameExceedingMaxLength_ThrowsAppException()
    {
        string tooLong = new('A', SplitService.MaxNameLength + 1);
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([Expense(tooLong, 10m)]));
        Assert.Equal(ErrorCodes.NameTooLong, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithDescriptionExceedingMaxLength_ThrowsAppException()
    {
        var expense = new Expense
        {
            PaidBy = "Ana",
            Description = new string('D', SplitService.MaxDescriptionLength + 1),
            Category = Category.Otros,
            Amount = 10m
        };

        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([expense]));
        Assert.Equal(ErrorCodes.DescriptionTooLong, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithUndefinedCategory_ThrowsAppException()
    {
        var expense = new Expense
        {
            PaidBy = "Ana",
            Description = "Prueba",
            Category = (Category)999,
            Amount = 10m
        };

        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([expense]));
        Assert.Equal(ErrorCodes.CategoryInvalid, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithNegativeAmount_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([Expense("Ana", -1m)]));
        Assert.Equal(ErrorCodes.AmountNegative, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithAmountAboveMaximum_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() =>
            _service.CalculateSplit([Expense("Ana", SplitService.MaxAmount + 0.01m)]));
        Assert.Equal(ErrorCodes.AmountTooLarge, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithMoreThanTwoDecimals_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit([Expense("Ana", 10.123m)]));
        Assert.Equal(ErrorCodes.AmountInvalidDecimals, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WithTooManyExpenses_ThrowsAppException()
    {
        var expenses = Enumerable.Range(1, SplitService.MaxExpenses + 1)
            .Select(i => Expense($"P{i}", 1m))
            .ToList();

        var ex = Assert.Throws<AppException>(() => _service.CalculateSplit(expenses));
        Assert.Equal(ErrorCodes.TooManyExpenses, ex.Code);
    }

    [Fact]
    public void CalculateSplit_WhenEveryonePaidZero_ReturnsNoTransfers()
    {
        List<Expense> expenses =
        [
            Expense("Ana", 0m),
            Expense("Beto", 0m),
            Expense("Carla", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(0m, result.Total);
        Assert.Equal(3, result.People.Count);
        Assert.All(result.People, person =>
        {
            Assert.Equal(0m, person.FairShare);
            Assert.Equal(0m, person.Balance);
        });
        Assert.Empty(result.Transfers);
    }

    [Fact]
    public void CalculateSplit_WithOnePayerAndTwoConsumers_CreatesTwoTransfers()
    {
        List<Expense> expenses =
        [
            Expense("Ana", 90m),
            Expense("Beto", 0m),
            Expense("Carla", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(30m, result.People.Single(person => person.Name == "Ana").FairShare);
        Assert.Equal(60m, result.People.Single(person => person.Name == "Ana").Balance);
        Assert.Equal(2, result.Transfers.Count);
        Assert.Equal(60m, result.Transfers.Sum(transfer => transfer.Amount));
        AssertTransfersSettleAllBalances(result);
    }

    [Fact]
    public void CalculateSplit_WithDifferentNameCasingAndSpaces_GroupsTheSamePerson()
    {
        List<Expense> expenses =
        [
            Expense("Lucas   Perez", 60m),
            Expense("lucas perez", 40m),
            Expense("Ana", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(2, result.People.Count);
        var lucas = Assert.Single(
            result.People,
            person => person.Name.Equals("Lucas Perez", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(100m, lucas.TotalPaid);
        Assert.Equal(50m, lucas.Balance);
        AssertTransfersSettleAllBalances(result);
    }

    [Fact]
    public void CalculateSplit_WithAccentVariants_GroupsTheSamePerson()
    {
        List<Expense> expenses =
        [
            Expense("José", 60m),
            Expense("Jose", 40m),
            Expense("Ana", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(2, result.People.Count);
        Assert.Equal(100m, result.People.Single(person => person.Name == "José").TotalPaid);
    }

    [Fact]
    public void CalculateSplit_WhenShareHasRepeatingDecimals_ClosesEveryCent()
    {
        List<Expense> expenses =
        [
            Expense("Ana", 100m),
            Expense("Beto", 0m),
            Expense("Carla", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(100m, result.People.Sum(person => person.FairShare));
        Assert.Equal(0m, result.People.Sum(person => person.Balance));
        Assert.Equal(66.66m, result.Transfers.Sum(transfer => transfer.Amount));
        Assert.Contains(result.People, person => person.FairShare == 33.34m);
        Assert.Equal(2, result.People.Count(person => person.FairShare == 33.33m));
        AssertTransfersSettleAllBalances(result);
    }

    [Fact]
    public void CalculateSplit_AuditCounterexample_FindsOptimalThreeTransfers()
    {
        List<Expense> expenses =
        [
            Expense("Ana", 110m),
            Expense("Beto", 0m),
            Expense("Carla", 70m),
            Expense("Diego", 10m),
            Expense("Elena", 110m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(3, result.Transfers.Count);
        AssertTransfersSettleAllBalances(result);
    }

    [Fact]
    public void CalculateSplit_WithoutExactOppositePairs_FindsOptimalFourTransfers()
    {
        List<Expense> expenses =
        [
            Expense("P1", 50m),
            Expense("P2", 60m),
            Expense("P3", 10m),
            Expense("P4", 55m),
            Expense("P5", 65m),
            Expense("P6", 0m)
        ];

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(4, result.Transfers.Count);
        AssertTransfersSettleAllBalances(result);
    }

    [Fact]
    public void CalculateSplit_WithLargeGroupAboveExactThreshold_FallsBackCleanlyAndSettlesAll()
    {
        var expenses = Enumerable.Range(1, 25)
            .Select(i => Expense($"Persona {i:00}", i * 13.37m))
            .ToList();

        var result = _service.CalculateSplit(expenses);

        Assert.Equal(expenses.Sum(e => e.Amount), result.Total);
        Assert.Equal(result.Total, result.People.Sum(p => p.FairShare));
        Assert.Equal(0m, result.People.Sum(p => p.Balance));
        AssertTransfersSettleAllBalances(result);
    }

    private static void AssertTransfersSettleAllBalances(SplitResult result)
    {
        var balances = result.People.ToDictionary(
            person => person.Name,
            person => person.Balance,
            StringComparer.OrdinalIgnoreCase);

        foreach (var transfer in result.Transfers)
        {
            Assert.True(transfer.Amount > 0m);
            balances[transfer.From] += transfer.Amount;
            balances[transfer.To] -= transfer.Amount;
        }

        Assert.All(balances.Values, balance => Assert.Equal(0m, balance));
    }

    private static Expense Expense(string paidBy, decimal amount)
    {
        return new Expense
        {
            PaidBy = paidBy,
            Description = "Prueba",
            Category = Category.Otros,
            Amount = amount
        };
    }
}
