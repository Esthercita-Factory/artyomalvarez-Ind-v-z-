namespace InDivizia.Domain.Entities;

public class PersonAlias
{
    public Guid EventId { get; set; }
    public string PersonKey { get; set; } = string.Empty;
    public string Alias { get; set; } = string.Empty;
}
