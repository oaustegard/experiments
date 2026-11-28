# parse_int_list

`parse_int_list(s: str) -> list[int]`

Parse a string of comma-separated integers into a list of `int`s, in order. Spaces around each number are
allowed and ignored. Numbers may carry a leading `-` or `+`.

Examples:

```
parse_int_list("1,2,3")     == [1, 2, 3]
parse_int_list(" 4 , 5")    == [4, 5]
parse_int_list("-7")        == [-7]
```
