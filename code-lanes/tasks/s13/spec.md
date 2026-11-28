# format_size / parse_size

Write `format_size(n: int) -> str` and `parse_size(s: str) -> int`, using 1024-based units `B, KB, MB, GB, TB`.

**format_size.** Raise `ValueError` if `n` is not an `int` or is negative. If `n < 1024` return `"<n> B"`. Otherwise choose the largest unit (up to TB) for which the value `n / 1024**k` rounded half-up to one decimal place stays below 1024 (so a value that would round up to `1024.0` KB is shown in MB instead). Rounding is exact half-up (no float error: `1280` bytes is `1.25 KB`, shown `1.3 KB`). Show one decimal unless it is `.0`, in which case show an integer. Above TB the number simply grows (`2048 TB`). Format: number, a space, unit.

**parse_size.** Accepts optional surrounding whitespace, a non-negative number (digits, optionally `.` and more digits), optional whitespace, then an optional unit: `B`, `KB`, `MB`, `GB` or `TB`, case-insensitive. No unit means bytes. Return the byte count truncated toward zero. Raise `ValueError` for anything else (negative, `.5`, `5.`, other units, empty string, non-strings).

Examples:
```
format_size(512)       == "512 B"
format_size(1536)      == "1.5 KB"
format_size(1048575)   == "1 MB"
format_size(1280)      == "1.3 KB"
parse_size("1.5 kb")   == 1536
parse_size("2MB")      == 2097152
parse_size("10 XB")    -> ValueError
```
