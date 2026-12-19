using InDivizia.Domain.Entities;

namespace InDivizia.Api.Contracts;

public sealed record PersonSummaryResponse(
    string Name,
    decimal TotalPaid,
    decimal FairShare,
    decimal Balance);

public sealed record TransferResponse(
    string From,
    string To,
    decimal Amount);

public sealed record SplitResponse(
    decimal Total,
    IReadOnlyList<PersonSummaryResponse> People,
    IReadOnlyList<TransferResponse> Transfers);

public static class SplitContractMappings
{
    public static SplitResponse ToResponse(this SplitResult result)
    {
        ArgumentNullException.ThrowIfNull(result);

        return new SplitResponse(
            Total: result.Total,
            People: result.People
                .Select(p => new PersonSummaryResponse(p.Name, p.TotalPaid, p.FairShare, p.Balance))
                .ToList(),
            Transfers: result.Transfers
                .Select(t => new TransferResponse(t.From, t.To, t.Amount))
                .ToList());
    }
}
