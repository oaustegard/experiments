# glob_match

Write `glob_match(pattern: str, text: str) -> bool` that returns True iff the whole of `text` matches the glob `pattern`.

Pattern syntax:

- `*` matches any sequence of characters, including the empty one and including `/`.
- `?` matches exactly one character.
- `[abc]` matches one character from the set; `a-z` inside brackets is an inclusive range (a range whose start is after its end matches nothing). A `-` that is first or last in the set is literal.
- `[!abc]` matches one character not in the set.
- In a set, the first character after `[` (or after `[!`) is always a member, even if it is `]`, so `[]a]` matches `]` or `a`. A backslash has no special meaning inside a set.
- A `[` with no closing `]` after it is an ordinary literal `[`.
- Outside a set, a backslash makes the next character literal (`\*`, `\?`, `\[`, `\\`). A trailing lone backslash is a literal backslash.
- Everything else matches itself, case-sensitively.

An empty pattern matches only the empty string. Matching must not take exponential time: `glob_match("*a" * 20 + "b", "a" * 200)` must return False almost instantly.

Examples:
```
glob_match("*.py", "a/b/main.py")   == True
glob_match("file[0-9]?.txt", "file7x.txt") == True
glob_match("[!a-c]*", "apple")      == False
glob_match("a\\*b", "a*b")          == True      # pattern is a\*b
```
