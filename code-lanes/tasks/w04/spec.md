# isBalanced

```swift
func isBalanced(_ s: String) -> Bool
```

Return `true` if the brackets in `s` are balanced.

Work on **Unicode scalars**. The brackets are `(` `)`, `[` `]` and `{` `}`. Every other scalar (letters, `<`, `>`, emoji, whitespace, ...) is ignored.

Rules:
- Each opening bracket must be closed by the matching closing bracket, in the correct nesting order. A closing bracket with nothing open, or of the wrong kind, makes the string unbalanced. Anything still open at the end makes it unbalanced.
- A backslash (`\`) escapes the scalar right after it: that next scalar is skipped and never counts as a bracket (nor as an escape). The backslash itself is also ignored. A backslash at the very end of the string escapes nothing.
- The empty string is balanced.

Examples (shown as Swift string values):
- `"a(b[c]{d})"` is balanced.
- `"([)]"` is not balanced.
- `"\\(("` is the three scalars `\ ( (` : the first `(` is escaped, so one `(` is left open, which is not balanced.
- `"(\\))"` is the scalars `( \ ) )`: the first `)` is escaped, so the final `)` closes the `(`, which is balanced.
