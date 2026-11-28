# split_amount

`split_amount(total: int, parts: int) -> list[int]`

Divide a non-negative integer `total` (for example a number of cents) into `parts` shares (`parts >= 1`) as
evenly as possible. Return a list of `parts` non-negative integers that sums to `total`, where no two shares
differ by more than 1.

Examples:

```
split_amount(12, 3)  == [4, 4, 4]
split_amount(0, 2)   == [0, 0]
split_amount(5, 1)   == [5]
```
