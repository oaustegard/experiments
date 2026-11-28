# split_table_row

Write `split_table_row(line: str) -> list[str]` that splits one Markdown table row into cell strings.

Rules, applied in order:

1. Strip leading and trailing whitespace from `line`. If nothing remains, return `[]`.
2. A pipe is *escaped* when it is immediately preceded by a backslash that is itself part of the left-to-right scan as an escape: scanning left to right, the two-character sequence `\|` is an escaped pipe; every other `|` is a separator. (A backslash before any other character is just a character.)
3. If the line starts with `|`, remove that first pipe. Then, if the remaining text ends with a separator pipe (not an escaped one), remove that last pipe.
4. Split what is left at the separator pipes. In each cell, replace every `\|` with `|`, then strip whitespace.

Cells may be empty strings.

Examples:
```
split_table_row("| a | b | c |")        == ["a", "b", "c"]
split_table_row("x | y")               == ["x", "y"]
split_table_row("| a \\| b | c |")     == ["a | b", "c"]     # text is | a \| b | c |
split_table_row("| a |  | c")          == ["a", "", "c"]
split_table_row("   ")                 == []
split_table_row("|")                   == [""]
```
