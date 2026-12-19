using System.Security.Cryptography;

namespace InDivizia.Application.Common;

public static class TokenGenerator
{
    public static string Generate()
    {
        Span<byte> bytes = stackalloc byte[32]; // 256 bits
        RandomNumberGenerator.Fill(bytes);
        return Convert.ToHexString(bytes);
    }
}
