# number_to_words

Write `number_to_words(n: int) -> str` spelling an integer in English words.

- Range: `-999_999_999` to `999_999_999`. Raise `ValueError` outside that range, or if `n` is not an `int` (a `bool` is invalid).
- `0` is `"zero"`. Negative numbers are `"minus "` followed by the words for the absolute value.
- Words: `one` .. `nineteen`, tens `twenty thirty forty fifty sixty seventy eighty ninety`. Numbers 21-99 that are not multiples of ten are hyphenated (`forty-two`).
- Hundreds: `"<digit> hundred"`, followed by a space and the rest if nonzero (`one hundred five`). No `and`.
- Groups of three digits are separated with the scale words `thousand` and `million`; a group that is zero is omitted entirely. Groups are written in order, separated by single spaces, with the scale word after the group's number (`twelve thousand three hundred forty-five`). Scale words are singular always (`two million`).

Examples:
```
number_to_words(0)         == "zero"
number_to_words(42)        == "forty-two"
number_to_words(1005)      == "one thousand five"
number_to_words(-110)      == "minus one hundred ten"
number_to_words(2_000_017) == "two million seventeen"
number_to_words(10**9)     -> ValueError
```
