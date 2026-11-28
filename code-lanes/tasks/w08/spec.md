# rotateMatrix

```swift
func rotateMatrix(_ m: [[Int]], quarterTurns: Int) -> [[Int]]?
```

Rotate a rectangular matrix (an array of rows) by `quarterTurns` quarter turns clockwise, and return the new matrix.

Rules:
- A positive count rotates clockwise, a negative count counter-clockwise. Any `Int` is allowed (only the value modulo 4 matters; `-1` is the same as `3`, `5` the same as `1`).
- A rotation by an odd number of quarter turns turns an R x C matrix into a C x R matrix.
- The matrix must be rectangular: every row has the same length. If rows have different lengths, return `nil`, whatever the turn count.
- If the matrix has no rows, or its rows have no columns (`[]`, `[[]]`, `[[], []]`), return `[]`.
- A turn count that is a multiple of 4 returns the matrix unchanged.

Examples:
- `rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: 1)` returns `[[4, 1], [5, 2], [6, 3]]`
- `rotateMatrix([[1, 2], [3, 4]], quarterTurns: -1)` returns `[[2, 4], [1, 3]]`
- `rotateMatrix([[1, 2, 3], [4, 5, 6]], quarterTurns: 2)` returns `[[6, 5, 4], [3, 2, 1]]`
- `rotateMatrix([[1, 2], [3]], quarterTurns: 1)` returns `nil`
