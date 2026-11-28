# parseRoman

```swift
func parseRoman(_ s: String) -> Int?
```

Convert a Roman numeral to an integer, accepting only the standard (canonical) form. Return `nil` for anything else.

Symbols: `I`=1, `V`=5, `X`=10, `L`=50, `C`=100, `D`=500, `M`=1000.

Rules:
- Only uppercase `I V X L C D M` are allowed. Lowercase letters, spaces and other characters give `nil`.
- The numeral must be the one canonical writing of a number from 1 to 3999. That is the form made from thousands, hundreds, tens and ones groups written in this form: 1-3 repeated symbols or the subtractive pairs `IV`, `IX`, `XL`, `XC`, `CD`, `CM`. So `IIII`, `VX`, `IC`, `IL`, `XM`, `VV`, `IIV`, and `MMMM` (4000) are all invalid; so is any other non-canonical ordering.
- The empty string gives `nil`.

Examples:
- `parseRoman("MCMXCIV")` returns `1994`
- `parseRoman("XLII")` returns `42`
- `parseRoman("IIII")` returns `nil`
- `parseRoman("mcm")` returns `nil`
