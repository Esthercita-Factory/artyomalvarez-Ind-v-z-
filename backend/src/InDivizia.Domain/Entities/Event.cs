namespace InDivizia.Domain.Entities;

public class Event
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = "Juntada";
    public int EstimatedPeople { get; set; } = 10;
    public DateTime CreatedAt { get; set; }
    public string EditToken { get; set; } = string.Empty;
    public string ReadToken { get; set; } = string.Empty;
    public int GuestCounter { get; set; }
    public List<Expense> Expenses { get; set; } = new();
    public List<PersonAlias> Aliases { get; set; } = new();
}
