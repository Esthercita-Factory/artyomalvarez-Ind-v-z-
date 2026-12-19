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
            .Include(e => e.Expenses)
            .Include(e => e.Aliases)
            .FirstOrDefaultAsync(e => e.Id == id, ct);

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
