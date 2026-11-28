# merge_intervals

Write `merge_intervals(intervals)`.

`intervals` is a list of `(start, end)` pairs (tuples or 2-element lists) of numbers, each a closed interval. Return a new list of tuples where all intervals that overlap or touch (share at least one point, so `(1, 3)` and `(3, 5)` merge, but `(1, 3)` and `(4, 5)` do not) are combined into one, sorted by start ascending.

- Empty input returns `[]`.
- A pair with `start > end` raises `ValueError` (checked even if the list is otherwise fine). `start == end` is a valid single-point interval.
- The input list must not be modified.
- Output items are always tuples.

Examples:
```
merge_intervals([(5, 6), (1, 3), (2, 4)])   # [(1, 4), (5, 6)]
merge_intervals([[1, 3], [3, 5], [7, 7]])   # [(1, 5), (7, 7)]
merge_intervals([(1, 10), (2, 3)])          # [(1, 10)]
```
