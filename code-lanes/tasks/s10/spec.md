# check_brackets

Write `check_brackets(s: str) -> int` that checks bracket balance and returns `-1` if `s` is fine, otherwise the 0-based index of the first problem.

Brackets are `()`, `[]` and `{}`. All other characters are ignored, except quotes:

- A `"` or `'` outside a string starts a string literal that ends at the next unescaped quote of the same kind. Inside a string a backslash escapes the next character (so `\"` does not end it). Brackets inside strings are ignored. Outside strings, a backslash is an ordinary character.

Scan left to right:

1. A closing bracket with no open bracket, or whose kind differs from the most recently opened bracket, is a problem: return its index immediately.
2. At the end of the input, if a string is still open, return the index of its opening quote.
3. Otherwise, if brackets remain open, return the index of the earliest still-open opening bracket (the outermost one).
4. Otherwise return `-1`.

Examples:
```
check_brackets("f(a[1], {b: 2})")   == -1
check_brackets("(]")                == 1
check_brackets("x = '(' + \"[\"")   == -1
check_brackets("((a)")              == 0
check_brackets("a ) b")             == 2
```
