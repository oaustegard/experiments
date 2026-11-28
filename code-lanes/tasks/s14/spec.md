# expand_cron_field

Write `expand_cron_field(field: str, lo: int, hi: int) -> list[int]` expanding one cron-style field into the sorted list of distinct integers it denotes, within the inclusive range `lo..hi`.

A field is one or more comma-separated items. Each item is a *range* optionally followed by `/step`:

- `*` : every value `lo..hi`
- `a-b` : every value `a..b`
- `a` : just `a`; but with a step (`a/s`) it means `a..hi`
- `/s` after a range (`*/15`, `10-30/5`, `5/10`): take every `s`-th value starting from the range start.

`a`, `b` and `s` are non-negative decimal integers written with digits only; `s` must be at least 1. Values must satisfy `lo <= a <= b <= hi`. Duplicates across items are merged.

Raise `ValueError` for: an empty field or empty item (`""`, `"1,,2"`, `"1,"`), out-of-range values, `a > b`, step `0`, non-numeric text, signs, spaces, or malformed items such as `1-2-3`, `*-5`, `*/`, `1//2`.

Examples:
```
expand_cron_field("*/15", 0, 59)     == [0, 15, 30, 45]
expand_cron_field("1-5,7", 0, 7)     == [1, 2, 3, 4, 5, 7]
expand_cron_field("5/20,0-2", 0, 59) == [0, 1, 2, 5, 25, 45]
expand_cron_field("60", 0, 59)       -> ValueError
```
