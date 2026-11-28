# format_duration

`format_duration(seconds: int) -> str`

Render a non-negative whole number of seconds as hours, minutes and seconds, using the unit letters `h`, `m`
and `s` after each number, units in that order and separated by a single space. Minutes and seconds are between
0 and 59; there is no unit larger than hours, so hours can exceed 24. Numbers have no leading zeros.

Examples:

```
format_duration(3661)    == "1h 1m 1s"
format_duration(7384)    == "2h 3m 4s"
format_duration(90061)   == "25h 1m 1s"
```
