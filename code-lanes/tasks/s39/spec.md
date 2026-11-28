# moving_average

Write `moving_average(values, window)` computing a trailing moving average that tolerates missing data.

`values` is a list whose items are numbers or `None` (missing). `window` is an int >= 1 (bool invalid, else `ValueError`, checked first).

Return a list the same length as `values`. Element `i` is the mean of the non-`None` numbers among `values[max(0, i - window + 1) : i + 1]` (the last `window` items up to and including `i`; at the start fewer items are available and that is fine). If none of those items is a number, element `i` is `None`. The mean is a plain float division (`sum / count`).

`values` is not modified. An empty list returns `[]`.

Examples:
```
moving_average([1, 2, 3, 4], 2)           # [1.0, 1.5, 2.5, 3.5]
moving_average([2, None, 4], 2)           # [2.0, 2.0, 4.0]
moving_average([None, None, 6], 2)        # [None, None, 6.0]
moving_average([4, 8], 10)                # [4.0, 6.0]
```
