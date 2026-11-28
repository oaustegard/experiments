# wrap_text

Write `wrap_text(text: str, width: int) -> list[str]` that word-wraps `text` greedily into lines of at most `width` characters.

- Words are the pieces of `text.split()` (any whitespace separates words; runs of whitespace collapse). Lines contain words joined by single spaces, with no leading or trailing spaces.
- Greedy: a word goes on the current line if it fits (line length + 1 + word length <= `width`), otherwise it starts a new line.
- A word longer than `width` is broken: first the current line (if any) is closed; then the word is cut into pieces of exactly `width` characters, each emitted as its own line, until the remainder is at most `width` long; that remainder becomes the current line, which later words may join.
- Text with no words returns `[]`.
- Raise `ValueError` if `width` is not an int or is less than 1.

Examples:
```
wrap_text("the quick brown fox", 10)   == ["the quick", "brown fox"]
wrap_text("ab abcdefghij x", 4)        == ["ab", "abcd", "efgh", "ij x"]
wrap_text("   ", 5)                    == []
wrap_text("hi", 0)                     -> ValueError
```
