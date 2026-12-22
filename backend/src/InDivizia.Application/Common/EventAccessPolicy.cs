using System.Security.Cryptography;
using System.Text;
using InDivizia.Application.Interfaces;
using InDivizia.Domain.Entities;

namespace InDivizia.Application.Common;

public sealed class EventAccessPolicy : IEventAccessPolicy
{
    public bool EnsureAccess(Event evt, string? token, string? userId, bool requireEdit)
    {
        ArgumentNullException.ThrowIfNull(evt);

        bool isOwner = !string.IsNullOrWhiteSpace(userId)
                       && !string.IsNullOrWhiteSpace(evt.OwnerUserId)
                       && string.Equals(evt.OwnerUserId, userId.Trim(), StringComparison.Ordinal);

        if (isOwner)
            return true;

        EnsureToken(evt, token, requireEdit);
        return FixedTimeEquals(evt.EditToken, token!);
    }

    public static void EnsureToken(Event evt, string? token, bool requireEdit)
    {
        if (string.IsNullOrWhiteSpace(token))
            throw new AppException(
                ErrorCodes.TokenMissing,
                "Falta el header X-Event-Token.",
                401);

        var matchEdit = FixedTimeEquals(evt.EditToken, token);
        var matchRead = FixedTimeEquals(evt.ReadToken, token);

        if (requireEdit && !matchEdit)
            throw new AppException(
                ErrorCodes.TokenInvalid,
                "Se requiere el token de edición.",
                403);

        if (!requireEdit && !matchEdit && !matchRead)
            throw new AppException(
                ErrorCodes.TokenInvalid,
                "Token inválido.",
                403);
    }

    private static bool FixedTimeEquals(string a, string b)
    {
        var bytesA = Encoding.UTF8.GetBytes(a);
        var bytesB = Encoding.UTF8.GetBytes(b);
        return bytesA.Length == bytesB.Length
               && CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
    }
}
