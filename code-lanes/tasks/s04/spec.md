# rle_encode / rle_decode

Write two functions, `rle_encode(s: str) -> str` and `rle_decode(s: str) -> str`.

**Encoding.** Replace each maximal run of identical characters by its length in decimal (always written, even when 1) followed by the character. If the character is an ASCII digit (`0`-`9`) or a backslash, a backslash is written between the count and the character. The empty string encodes to the empty string.

**Decoding.** The input is a sequence of units: a decimal count, then either a backslash followed by any single character, or a single character that is not a digit and not a backslash. Each unit expands to that character repeated count times. The empty string decodes to the empty string.

`rle_decode` raises `ValueError` if: a unit has no count (the string starts with a non-digit, or two units are not each preceded by a count); a count is zero or has a leading zero (`0a`, `01a`); the input ends after a count; or it ends with a lone backslash.

For every string `s`, `rle_decode(rle_encode(s)) == s`.

Examples:
```
rle_encode("aaabcc")   == "3a1b2c"
rle_encode("11")       == "2\\1"        # the text is 2\1
rle_encode("a\\")      == "1a1\\\\"     # the text is 1a1\\
rle_decode("12x")      == "xxxxxxxxxxxx"
rle_decode("3a")       == "aaa"
rle_decode("a")        -> ValueError
```
