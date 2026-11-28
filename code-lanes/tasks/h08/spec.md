# whole_quotients

`whole_quotients(values: list[int], divisor: int) -> list[int]`

`divisor` is a positive integer. Return a new list with each value divided by `divisor`, as a whole number
(an `int`, not a float), in the same order. Do not use floating-point arithmetic; the values can be huge.

Examples:

```
whole_quotients([10, 20, 35], 5)  == [2, 4, 7]
whole_quotients([7, 8, 9], 2)     == [3, 4, 4]
whole_quotients([], 3)            == []
```
