# tokenize

Write `tokenize(src: str) -> list[tuple[str, str]]` for a tiny expression language. It returns `(kind, text)` tuples.

- Whitespace separates tokens and is skipped. `#` starts a comment running to the end of the line (skipped).
- `NUM`: digits, optionally followed by `.` and one or more digits (`3`, `3.14`). Text is the literal source text. A number is not glued to a following name: `3abc` is `NUM "3"`, `IDENT "abc"`.
- `IDENT`: a letter or `_`, then letters, digits or `_` (ASCII only).
- `STR`: starts and ends with `"`. Inside, `\"` is a quote and `\\` a backslash; any other backslash sequence is an error. The token text is the *decoded* content without the quotes. A string may contain newlines.
- `OP`: the longest match of these two-character operators `==  !=  <=  >=  &&  ||` or else one of the single characters `+ - * / < > = ! ( ) , ;`.

Raise `ValueError` for an unterminated string, a bad escape, or any character not covered above (including a lone `&` or `|`, and a `.` that is not inside a number: `.5` is an error, and `1.` is `NUM "1"` followed by an error on the `.`).

Example:
```
tokenize('x1 <= 3.5 # hi\nprint("a\\"b")') == [
    ("IDENT","x1"), ("OP","<="), ("NUM","3.5"),
    ("IDENT","print"), ("OP","("), ("STR",'a"b'), ("OP",")")]
tokenize("a === b") == [("IDENT","a"), ("OP","=="), ("OP","="), ("IDENT","b")]
tokenize("a & b")   -> ValueError
```
