# weekday

Write `weekday(year, month, day)` returning the day of the week as one of `"Mon"`, `"Tue"`, `"Wed"`, `"Thu"`, `"Fri"`, `"Sat"`, `"Sun"`, using the proleptic Gregorian calendar (leap year: divisible by 4, except centuries not divisible by 400). Do not use the `datetime` or `calendar` modules.

- `year` is an int >= 1, `month` 1..12, `day` valid for that month and year (February has 29 days only in leap years).
- Anything invalid (out-of-range values, non-ints, bools) raises `ValueError`.

Examples:
```
weekday(2000, 1, 1)     # "Sat"
weekday(2024, 2, 29)    # "Thu"
weekday(1900, 3, 1)     # "Thu"    (1900 is not a leap year)
weekday(2023, 2, 29)    # raises ValueError
```
