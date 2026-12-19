namespace InDivizia.Domain.Entities;

public class Expense
{
    public Guid Id { get; set; }
    public Guid? EventId { get; set; }
    public string PaidBy { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public Category Category { get; set; }
    public decimal Amount { get; set; }
    public string? ReceiptPath { get; set; }
    public DateTime CreatedAt { get; set; }
}
