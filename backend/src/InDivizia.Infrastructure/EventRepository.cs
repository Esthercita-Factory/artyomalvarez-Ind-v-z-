using InDivizia.Application.Interfaces;
using InDivizia.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace InDivizia.Infrastructure;

public class EventRepository : IEventRepository
{
    private readonly AppDbContext _db;

    public EventRepository(AppDbContext db) => _db = db;

    public Task<Event?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _db.Events
            .AsSplitQuery()
            .Include(e => e.Expenses.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id))
            .Include(e => e.Aliases.OrderBy(x => x.PersonKey))
            .FirstOrDefaultAsync(e => e.Id == id, ct);

    public async Task<IReadOnlyList<Event>> ListByOwnerAsync(
        string ownerUserId,
        int limit,
        CancellationToken ct = default)
    {
        return await _db.Events
            .AsNoTracking()
            .AsSplitQuery()
            .Where(e => e.OwnerUserId == ownerUserId)
            .OrderByDescending(e => e.UpdatedAt)
            .ThenByDescending(e => e.CreatedAt)
            .Take(limit)
            .Include(e => e.Expenses.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id))
            .Include(e => e.Aliases.OrderBy(x => x.PersonKey))
            .ToListAsync(ct);
    }

    public async Task AddAsync(Event evt, CancellationToken ct = default) =>
        await _db.Events.AddAsync(evt, ct);

    public void Update(Event evt)
    {
        if (_db.Entry(evt).State == EntityState.Detached)
        {
            _db.Events.Update(evt);
        }
    }

    public void Remove(Event evt) => _db.Events.Remove(evt);

    public Task SaveChangesAsync(CancellationToken ct = default) =>
        _db.SaveChangesAsync(ct);
}
