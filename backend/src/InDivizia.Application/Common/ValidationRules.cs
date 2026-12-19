namespace InDivizia.Application.Common;

public static class ValidationRules
{
    public const int MaxPeoplePerEvent = 500;
    public const int MaxExpensesPerEvent = 2000;
    public const int MaxNameLength = 60;
    public const int MaxDescriptionLength = 200;
    public const decimal MaxAmount = 1_000_000_000m;
    public const int MaxAmountDecimals = 2;
    public const int MinEstimatedPeople = 2;
    public const int MaxEstimatedPeople = 500;

    public static readonly string[] AllowedEventTypes =
        { "Asado", "Fiesta", "Viaje", "Juntada" };
}
