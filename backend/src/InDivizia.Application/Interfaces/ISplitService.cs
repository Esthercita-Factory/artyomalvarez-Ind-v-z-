using InDivizia.Domain.Entities;

namespace InDivizia.Application.Interfaces;

public interface ISplitService
{
    SplitResult CalculateSplit(IReadOnlyList<Expense> expenses);
}
