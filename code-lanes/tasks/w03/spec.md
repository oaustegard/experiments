# rleDecode

```swift
func rleDecode(_ s: String) -> String?
```

Decode a run-length encoded string, or return `nil` if it is malformed.

The input is a sequence of zero or more runs. A run is a count followed by exactly one character: the count is one or more ASCII digits (`0`-`9`), and the character is any single Swift `Character` that is not an ASCII digit (so letters, spaces, punctuation, emoji and `"\r\n"` are all allowed). Work on `Character`s, not Unicode scalars. The run expands to that character repeated count times.

A string is malformed, and gives `nil`, if:
- it has digits not followed by a character (trailing digits), or a character with no count before it;
- a count starts with `0` (so `0a` and `03a` are malformed);
- a count has more than 6 digits, or its value is above 100000.

The empty string decodes to the empty string.

Examples:
- `rleDecode("3a2b1c")` returns `"aaabbc"`
- `rleDecode("10x")` returns `"xxxxxxxxxx"`
- `rleDecode("")` returns `""`
- `rleDecode("2ab")` returns `nil` (`b` has no count)
- `rleDecode("0a")` returns `nil`
