# convert_base

Write `convert_base(s, from_base, to_base)` converting an integer written in one base to another.

- Bases are ints from 2 to 36, otherwise `ValueError` (bool invalid).
- `s` is an optional `-` followed by one or more digits. Digits are `0-9` then letters `a-z`; input letters may be upper or lower case. A digit not valid in `from_base`, an empty digit part, whitespace, a `+` sign or any other character raises `ValueError`.
- Output uses lowercase letters, no leading zeros (except the single digit `"0"`), and a leading `-` for negative values. Zero (including `"-0"` or `"-000"`) is `"0"`, never `"-0"`.
- Numbers may be arbitrarily large.

Examples:
```
convert_base("255", 10, 16)    # "ff"
convert_base("-FF", 16, 2)     # "-11111111"
convert_base("0010", 2, 10)    # "2"
convert_base("z", 36, 10)      # "35"
convert_base("12", 2, 10)      # raises ValueError
```
