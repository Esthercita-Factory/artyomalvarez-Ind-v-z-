using InDivizia.Domain.Entities;

namespace InDivizia.Application.Interfaces;

public interface IEventRepository
{
    Task<Event?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<IReadOnlyList<Event>> ListByOwnerAsync(string ownerUserId, int limit, CancellationToken ct = default);
    Task AddAsync(Event evt, CancellationToken ct = default);
    void Update(Event evt);
    void Remove(Event evt);
    Task SaveChangesAsync(CancellationToken ct = default);
}
