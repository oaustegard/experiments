# to_roman / from_roman

Write two functions, `to_roman(n: int) -> str` and `from_roman(s: str) -> int`, for standard Roman numerals.

**to_roman.** Converts an integer from 1 to 3999 to its canonical (shortest, subtractive) uppercase form: `I V X L C D M`, with the six subtractive pairs `IV IX XL XC CD CM`. Raise `ValueError` if `n` is not an `int` (a `bool` counts as invalid) or is outside 1..3999.

**from_roman.** Converts a numeral back to an int. Only canonical numerals are accepted, i.e. exactly those strings that `to_roman` can produce. Raise `ValueError` for everything else: the empty string, lowercase or other characters, non-strings, non-canonical forms such as `IIII`, `VX`, `IC`, `XM`, `IIX`, `VV`, `MMMM`, or surrounding whitespace.

For every n in 1..3999, `from_roman(to_roman(n)) == n`.

Examples:
```
to_roman(1994)        == "MCMXCIV"
to_roman(49)          == "XLIX"
from_roman("MMXXIV")  == 2024
from_roman("IC")      -> ValueError
to_roman(0)           -> ValueError
```
