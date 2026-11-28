# parse_query

Write `parse_query(qs: str) -> dict[str, list[str]]` parsing a URL query string.

- A single leading `?` is removed first.
- Split on `&`; empty pairs (from `&&`, a leading or trailing `&`, or an empty string) are skipped.
- Each pair is split on its first `=`. A pair with no `=` has the value `""`. The key may be empty (`=x` gives key `""`).
- In keys and values, `+` means a space, and `%XX` (two hex digits, either case) is a byte; the bytes of the whole key or value are decoded as UTF-8 (invalid sequences become U+FFFD). A `%` not followed by two hex digits is kept literally. `%2B` decodes to a literal `+` (decode `+` first, then percent-escapes).
- The result maps each key to the list of its values in order of appearance; repeated keys accumulate in that list.

Examples:
```
parse_query("a=1&b=2&a=3")      == {"a": ["1", "3"], "b": ["2"]}
parse_query("?q=hello+w%C3%B6rld&flag") == {"q": ["hello wörld"], "flag": [""]}
parse_query("x=100%&y=%zz")     == {"x": ["100%"], "y": ["%zz"]}
parse_query("")                 == {}
```
