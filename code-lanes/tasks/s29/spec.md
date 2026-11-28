# round_half_even

Write `round_half_even(s, n)` that rounds a decimal number given as a string to `n` places after the decimal point, using round-half-to-even, and returns a string. Do the arithmetic exactly (no float).

- `s` matches an optional `+` or `-`, one or more ASCII digits, and optionally `.` followed by one or more ASCII digits. Anything else (spaces, `.5`, `5.`, exponent, empty) raises `ValueError`.
- `n` must be an int >= 0 (bool invalid), else `ValueError`.
- The result always has exactly `n` digits after the point (zero-padded if needed), and no point at all when `n == 0`.
- The integer part has no leading zeros (but at least one digit).
- A result equal to zero has no sign, so `"-0.001"` to 2 places is `"0.00"`. A `+` sign is dropped.
- A tie (exactly half) goes to the even last digit.

Examples:
```
round_half_even("2.5", 0)      # "2"
round_half_even("3.5", 0)      # "4"
round_half_even("-1.005", 2)   # "-1.00"   (tie, 0 is even)
round_half_even("0.1251", 2)   # "0.13"    (above the tie)
round_half_even("7", 2)        # "7.00"
```
