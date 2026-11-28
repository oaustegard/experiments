# mergeIntervals

```swift
func mergeIntervals(_ intervals: [[Int]]) -> [[Int]]
```

Merge overlapping closed integer intervals. Each interval is an array `[start, end]`.

Rules:
- An element that does not have exactly 2 values is malformed and is ignored.
- If `start > end`, treat the interval as `[end, start]`.
- Two intervals merge when they overlap or share an endpoint (the next start is less than or equal to the current end). Intervals that are merely adjacent integers, like `[1, 2]` and `[3, 4]`, do not merge.
- The result holds the merged intervals sorted by start ascending, none overlapping.
- The input may be unsorted and may contain duplicates. An empty input, or input with only malformed elements, gives `[]`.
- Values can be any `Int`, including `Int.min` and `Int.max`, so do not do arithmetic that could overflow.

Examples:
- `mergeIntervals([[8, 10], [1, 3], [2, 6]])` returns `[[1, 6], [8, 10]]`
- `mergeIntervals([[1, 4], [4, 5]])` returns `[[1, 5]]`
- `mergeIntervals([[5, 1], [3]])` returns `[[1, 5]]`
