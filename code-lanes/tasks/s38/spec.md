# days_between

Write `days_between(start, end)` returning the signed number of days from `start` to `end` as an int. Do not use the `datetime` or `calendar` modules.

- Both arguments are strings in exactly the form `YYYY-MM-DD`: four digits, a dash, two digits, a dash, two digits, all ASCII, no whitespace. The year is 0001..9999.
- Dates use the proleptic Gregorian calendar (leap year: divisible by 4, except centuries not divisible by 400). A date that does not exist (month 13, February 30, 2023-02-29, year 0000, ...) raises `ValueError`. So does any string not in the exact form, or a non-string.
- The result is positive when `end` is later than `start`, negative when earlier, and `0` for the same date.

Examples:
```
days_between("2024-01-01", "2024-01-31")   # 30
days_between("2024-03-01", "2024-02-01")   # -29
days_between("1999-12-31", "2000-03-01")   # 61
days_between("2023-02-29", "2023-03-01")   # raises ValueError
```
