# diff_size

Write `diff_size(a: list[str], b: list[str]) -> int` returning the minimum number of single-line insertions plus deletions needed to turn the line list `a` into the line list `b` (a replaced line counts as one deletion plus one insertion).

Lines are compared after normalisation: trailing whitespace is removed from each line (`line.rstrip()`), and any line that is empty after that is dropped entirely, from both lists, before comparing. Leading whitespace and case are significant.

The result is `0` exactly when the normalised lists are equal. Inputs are not modified.

Examples:
```
diff_size(["a", "b", "c"], ["a", "c"])            == 1
diff_size(["a", "b"], ["b", "a"])                 == 2
diff_size(["x  ", "", "y"], ["x", "y", "   "])    == 0
diff_size([], ["p", "q"])                         == 2
diff_size(["  a"], ["a"])                         == 2
```
