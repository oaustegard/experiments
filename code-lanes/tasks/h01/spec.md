# format_money

`format_money(amount: str) -> str`

`amount` is a non-negative decimal number written as a string (digits with an optional fractional part, no
sign, no separators). Return it as US dollars: a leading `$`, thousands separated by commas, exactly two
digits after the decimal point, rounded to the nearest cent.

Examples:

```
format_money("1234.5")      == "$1,234.50"
format_money("7.891")       == "$7.89"
format_money("1000000")     == "$1,000,000.00"
```

Use only the standard library. Do not use floating point for the arithmetic; the input may have many digits.
