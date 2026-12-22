using InDivizia.Domain.Entities;

namespace InDivizia.Application.Interfaces;

public interface IEventAccessPolicy
{
    bool EnsureAccess(Event evt, string? token, string? userId, bool requireEdit);
}
