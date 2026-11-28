# evaluate

Write `evaluate(expr: str) -> float` that evaluates an arithmetic expression and returns a `float`.

Grammar (whitespace between tokens is ignored):

```
expr   := term (("+" | "-") term)*
term   := unary (("*" | "/") unary)*
unary  := ("-" | "+") unary | atom
atom   := NUMBER | "(" expr ")"
```

`NUMBER` is one or more digits optionally followed by `.` and one or more digits (so `.5` and `5.` are invalid). `*` and `/` bind tighter than `+` and `-`; operators of equal precedence are left-associative. Division is true division. Unary operators may be stacked (`--3` is 3, `2 - -3` is 5).

Errors:
- Division by zero raises `ZeroDivisionError`.
- Any malformed input raises `ValueError`: empty or blank input, unknown characters, unbalanced or empty parentheses, a missing operand (`2+`, `*3`), two numbers or two atoms in a row (`2 3`, `(1)(2)`), a non-string argument.

Examples:
```
evaluate("1 + 2 * 3")        == 7.0
evaluate("(1 + 2) * -3")     == -9.0
evaluate("10 / 4 / 5")       == 0.5
evaluate("2 * (3")           -> ValueError
evaluate("1 / (2 - 2)")      -> ZeroDivisionError
```
