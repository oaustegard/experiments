# parse_clamped

Write `parse_clamped(s, lo, hi)` that parses a string into an int and clamps it to the range `[lo, hi]`.

Accepted format of `s` (nothing else, no surrounding whitespace): an optional `+` or `-`, then one or more ASCII digits, where single underscores may separate digits (`"1_000"` is fine; a leading, trailing or doubled underscore is not). Leading zeros are fine.

- If `s` is not a string or does not match the format, return `None`.
- Otherwise return the value, clamped: below `lo` gives `lo`, above `hi` gives `hi`.
- `lo` and `hi` are ints; if `lo > hi` raise `ValueError` (checked first, before looking at `s`).
- Values may exceed 64 bits; no precision may be lost.
- `"-0"` parses to `0`.

Examples:
```
parse_clamped("42", 0, 100)            # 42
parse_clamped("1_000_000", 0, 999)     # 999
parse_clamped("-7", -5, 5)             # -5
parse_clamped("12a", 0, 100)           # None
parse_clamped("_1", 0, 100)            # None
```
