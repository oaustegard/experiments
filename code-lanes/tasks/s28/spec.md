# spiral_order

Write `spiral_order(matrix)`.

`matrix` is a list of rows (lists), all of the same length, possibly non-square. Return a flat list of its elements read in a clockwise spiral: start at the top-left, go right along the top row, then down the right column, then left along the bottom row, then up the left column, then continue inward.

- `[]` and `[[]]` (rows with no columns) return `[]`.
- If the rows have different lengths, raise `ValueError`.
- The input must not be modified; elements can be any values.

Examples:
```
spiral_order([[1, 2, 3],
              [4, 5, 6],
              [7, 8, 9]])        # [1, 2, 3, 6, 9, 8, 7, 4, 5]
spiral_order([[1, 2, 3, 4],
              [5, 6, 7, 8]])     # [1, 2, 3, 4, 8, 7, 6, 5]
spiral_order([[1], [2], [3]])    # [1, 2, 3]
```
