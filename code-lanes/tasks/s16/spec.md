# reindent

Write `reindent(text: str, n: int) -> str` that removes the common indentation from a block of text and then indents every non-blank line by exactly `n` spaces.

Steps:

1. Split `text` on `"\n"` (the number of lines, including a trailing empty piece, is preserved; rejoin with `"\n"`).
2. In each line, the leading whitespace is the run of spaces and tabs at its start. Each leading tab counts as 4 spaces (replace it by four spaces; tabs after the first non-whitespace character are untouched).
3. A *blank* line is one that is empty or contains only spaces/tabs. Blank lines become `""` and do not take part in step 4.
4. The common indent is the smallest leading-space count among non-blank lines (0 if there are none). Remove that many leading spaces from every non-blank line, then prepend `n` spaces to it. Everything after the leading whitespace (including trailing spaces) is kept as is.

Raise `ValueError` if `n` is not an `int` (a `bool` counts as invalid) or is negative.

Examples:
```
reindent("    a\n      b\n    c", 2) == "  a\n    b\n  c"
reindent("\tx\n\n  \n\t\ty\n", 0)    == "x\n\n\n    y\n"
reindent("  hi", -1)                 -> ValueError
reindent("", 3)                      == ""
```
