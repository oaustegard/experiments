# window_ranges

Write `window_ranges(nums, k)`.

For every window of `k` consecutive elements of the list `nums` (numbers), compute `max(window) - min(window)`. Return these values as a list, one per window, in order from the leftmost window.

- A list of length `n` has `n - k + 1` windows when `k <= n`; if `k > n` (or `nums` is empty) return `[]`.
- `k` must be an int >= 1 (bool invalid), otherwise `ValueError` (this check comes first, even for an empty list).
- `nums` is not modified.
- Must run in roughly linear time: a list of 100000 numbers with `k` = 1000 must finish in under 2 seconds.

Examples:
```
window_ranges([1, 3, 2, 5, 4], 3)    # [2, 3, 3]
window_ranges([4, 4, 4], 2)          # [0, 0]
window_ranges([7], 1)                # [0]
window_ranges([1, 2], 5)             # []
```
