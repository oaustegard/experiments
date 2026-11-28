# frac_calc

Write `frac_calc(a, op, b)` doing exact fraction arithmetic on strings.

- `a` and `b` are strings: an optional `-` (or `+`), ASCII digits, and optionally `/` followed by ASCII digits, e.g. `"3"`, `"-4/6"`, `"10/5"`. Denominators may not be zero. Whitespace, any other format, or a non-string argument raises `ValueError`.
- `op` is one of `"+"`, `"-"`, `"*"`, `"/"`; anything else raises `ValueError`. Division by a zero fraction raises `ZeroDivisionError`.
- Return the result in lowest terms as a string: `"n/d"` with `d > 1`, or just `"n"` when the value is a whole number. The sign, if any, is only on the numerator and zero is `"0"`. No `+` sign.
- Inputs need not be reduced and may have large numbers.

Examples:
```
frac_calc("1/2", "+", "1/3")    # "5/6"
frac_calc("3/4", "-", "3/4")    # "0"
frac_calc("-4/6", "*", "3")     # "-2"
frac_calc("2", "/", "-6")       # "-1/3"
frac_calc("1/0", "+", "1")      # raises ValueError
```
