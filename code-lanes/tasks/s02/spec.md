# iso_duration_seconds

Write `iso_duration_seconds(s: str) -> int | float` converting an ISO-8601 duration string to a total number of seconds.

Accepted forms (uppercase letters only, no whitespace, no sign):

- `PnW` : weeks only, e.g. `P2W`. It may not be combined with other components.
- `P[nD][T[nH][nM][nS]]` : days, hours, minutes, seconds, each optional but in that order.

A day is 86400 s, an hour 3600 s, a minute 60 s, a week 604800 s. `n` for D, H, M and W is a non-negative integer (digits only). The seconds value may have a fractional part (`1.5S`, digits on both sides of the dot). Years and months (`Y`, and `M` before the `T`) are not supported.

Return an `int` when the seconds value has no fractional part, otherwise a `float`.

Raise `ValueError` for anything else: a bare `P`, a `T` with no component after it (`PT`, `P1DT`), components out of order, repeated components, lowercase, empty string, non-strings.

Examples:
```
iso_duration_seconds("PT90S")        == 90
iso_duration_seconds("P1DT2H3M4S")   == 93784
iso_duration_seconds("PT0.5S")       == 0.5
iso_duration_seconds("P1M")          -> ValueError
```
