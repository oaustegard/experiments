# floor_ceil

Write `floor_ceil(a, x)`.

`a` is a list of numbers sorted in non-decreasing order (duplicates allowed) and `x` is a number. Return a tuple `(floor, ceil)`:

- `floor` is the largest element of `a` that is `<= x`, or `None` if every element is greater than `x`.
- `ceil` is the smallest element of `a` that is `>= x`, or `None` if every element is smaller than `x`.

If `x` is itself in `a`, both are `x`. An empty list gives `(None, None)`. The list is not modified. It must be fast: the tests call it about 13,000 times on a list of 10**6 elements and the whole run must finish in under 2 seconds (a linear scan per call is too slow).

Examples:
```
floor_ceil([1, 3, 3, 8], 5)    # (3, 8)
floor_ceil([1, 3, 3, 8], 3)    # (3, 3)
floor_ceil([1, 3, 3, 8], 0)    # (None, 1)
floor_ceil([1, 3, 3, 8], 9)    # (8, None)
```
