# count_set_bits

Write `count_set_bits(lo, hi)`: the total number of 1 bits in the binary representations of all integers from `lo` to `hi` inclusive.

- `lo` and `hi` must be ints (bool invalid) with `lo >= 0` and `hi >= 0`, otherwise `ValueError`.
- If `lo > hi` the range is empty and the answer is `0` (this is not an error).
- Ranges can be huge (`hi` up to about 10**18), so it must not loop over every number; it has to run in time roughly proportional to the number of bits (`hi` = 10**18 must finish in well under 1 second).

Examples:
```
count_set_bits(0, 3)     # 4    (0, 1, 10, 11 have 0+1+1+2 ones)
count_set_bits(5, 7)     # 7    (101, 110, 111 -> 2+2+3)
count_set_bits(8, 8)     # 1
count_set_bits(4, 3)     # 0
```
