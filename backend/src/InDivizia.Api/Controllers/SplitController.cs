using InDivizia.Api.Contracts;
using InDivizia.Application.Common;
using InDivizia.Application.Interfaces;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace InDivizia.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SplitController : ControllerBase
{
    private readonly ISplitService _splitService;

    public SplitController(ISplitService splitService)
    {
        _splitService = splitService;
    }

    [HttpPost]
    [EnableRateLimiting("write")]
    public ActionResult<SplitResponse> Calculate([FromBody] List<ExpenseRequest>? expenses)
    {
        if (expenses is null)
        {
            throw new AppException(
                ErrorCodes.ExpenseListEmpty,
                "El cuerpo de la solicitud es obligatorio.");
        }

        if (expenses.Any(item => item is null))
        {
            throw new AppException(
                ErrorCodes.SplitValidationError,
                "La lista no puede contener gastos nulos.");
        }

        var domainExpenses = expenses.Select(item => item.ToDomain()).ToList();
        var result = _splitService.CalculateSplit(domainExpenses);
        return Ok(result.ToResponse());
    }
}
