# top_k_frequent

Write `top_k_frequent(items, k)`.

`items` is a list of mutually comparable, hashable values (all strings or all ints). Return a list of the `k` most frequent distinct values, most frequent first.

- Ties in frequency are broken by the value itself, ascending (smaller value first).
- If `k` is larger than the number of distinct values, return all distinct values (still in that order).
- `k == 0` or empty `items` returns `[]`.
- A negative `k` or a non-int `k` (including bool) raises `ValueError`; `k` is checked first, even when `items` is empty.
- `items` is not modified.

Examples:
```
top_k_frequent(["b", "a", "b", "c", "c", "a", "d"], 2)   # ["a", "b"]   (a, b, c all 2; a < b < c)
top_k_frequent([3, 1, 3, 2, 3, 2], 2)                    # [3, 2]
top_k_frequent([5, 5], 4)                                # [5]
```
