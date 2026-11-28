# isValidISODate

```swift
func isValidISODate(_ s: String) -> Bool
```

Return `true` if `s` is a valid calendar date in the strict form `YYYY-MM-DD`.

Rules:
- The string is exactly 10 characters: four ASCII digits, `-`, two ASCII digits, `-`, two ASCII digits. Anything else is invalid: other lengths, missing zero padding, other separators, surrounding whitespace or newlines, signs, and non-ASCII digits (such as Arabic-Indic or full-width digits).
- The year is `0001` to `9999`. Year `0000` is invalid.
- The month is `01` to `12`.
- The day must exist in that month. Use the proleptic Gregorian calendar: a year is a leap year if it is divisible by 4, except years divisible by 100 that are not divisible by 400. February has 29 days in a leap year and 28 otherwise.
- The empty string is invalid.

Examples:
- `isValidISODate("2024-02-29")` returns `true`
- `isValidISODate("2023-02-29")` returns `false`
- `isValidISODate("2024-4-05")` returns `false`
- `isValidISODate("1900-02-29")` returns `false`
