using InDivizia.Api.Contracts;
using InDivizia.Api.Controllers;
using InDivizia.Application.Common;
using InDivizia.Application.Services;
using InDivizia.Domain.Entities;
using Microsoft.AspNetCore.Mvc;

namespace InDivizia.Tests;

public class SplitControllerTests
{
    private readonly SplitController _controller = new(new SplitService());

    [Fact]
    public void Calculate_WithNullBody_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _controller.Calculate(null));
        Assert.Equal(ErrorCodes.ExpenseListEmpty, ex.Code);
    }

    [Fact]
    public void Calculate_WithNullItem_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _controller.Calculate([null!]));
        Assert.Equal(ErrorCodes.SplitValidationError, ex.Code);
    }

    [Fact]
    public void Calculate_WithValidRequests_ReturnsOkWithSplitResponse()
    {
        List<ExpenseRequest> requests =
        [
            new() { PaidBy = "Ana", Description = "Asado", Category = Category.Insumos, Amount = 90m },
            new() { PaidBy = "Beto", Description = "No compró", Category = Category.Otros, Amount = 0m },
            new() { PaidBy = "Carla", Description = "No compró", Category = Category.Otros, Amount = 0m }
        ];

        var response = _controller.Calculate(requests);

        var ok = Assert.IsType<OkObjectResult>(response.Result);
        var payload = Assert.IsType<SplitResponse>(ok.Value);
        Assert.Equal(90m, payload.Total);
        Assert.Equal(3, payload.People.Count);
        Assert.Equal(2, payload.Transfers.Count);
        Assert.Equal(60m, payload.Transfers.Sum(t => t.Amount));
    }

    [Fact]
    public void Calculate_WhenListIsEmpty_ThrowsAppException()
    {
        var ex = Assert.Throws<AppException>(() => _controller.Calculate([]));
        Assert.Equal(ErrorCodes.ExpenseListEmpty, ex.Code);
    }

    [Fact]
    public void ExpenseRequest_ToDomain_MapsAllFieldsCleanly()
    {
        var request = new ExpenseRequest
        {
            PaidBy = "Lucas",
            Description = "Pasajes",
            Category = Category.Pasajes,
            Amount = 45.50m
        };

        var domain = request.ToDomain();

        Assert.Equal("Lucas", domain.PaidBy);
        Assert.Equal("Pasajes", domain.Description);
        Assert.Equal(Category.Pasajes, domain.Category);
        Assert.Equal(45.50m, domain.Amount);
    }
}
