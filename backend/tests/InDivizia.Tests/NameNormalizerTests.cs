using InDivizia.Application.Common;

namespace InDivizia.Tests;

public class NameNormalizerTests
{
    [Theory]
    [InlineData(null, "")]
    [InlineData("", "")]
    [InlineData("   ", "")]
    [InlineData("  María   José  ", "maria jose")]
    [InlineData("ANDRÉS", "andres")]
    [InlineData("Ángel Ñandú", "angel nandu")]
    [InlineData("  lucas   perez ", "lucas perez")]
    [InlineData("  José\tPérez  ", "jose perez")]
    public void Normalize_RemovesAccentsCollapsesSpacesAndLowercases(string? input, string expected)
    {
        Assert.Equal(expected, NameNormalizer.Normalize(input));
    }
}
