# topWords

```swift
func topWords(_ text: String, _ k: Int) -> [String]
```

Return the `k` most frequent words in `text`, each formatted as `"word:count"`.

Rules:
- A word is a maximal run of ASCII letters (`a`-`z`, `A`-`Z`) and ASCII digits (`0`-`9`). Every other scalar (spaces, punctuation, apostrophes, non-ASCII letters such as `é`, emoji, newlines) separates words. So `don't` is two words, `don` and `t`.
- Words are counted case-insensitively and reported in lowercase (only ASCII letters are lowercased).
- Order the result by count, highest first. Words with equal counts are ordered ascending by plain ASCII (byte) order, so digits come before letters.
- If `k <= 0`, return `[]`. If there are fewer than `k` distinct words, return all of them. Text with no words gives `[]`.

Examples:
- `topWords("the cat the dog the end", 1)` returns `["the:3"]`
- `topWords("b a c", 2)` returns `["a:1", "b:1"]`
- `topWords("Go go, GO! stop.", 5)` returns `["go:3", "stop:1"]`
