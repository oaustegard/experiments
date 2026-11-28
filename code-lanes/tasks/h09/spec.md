# title_case

`title_case(text: str) -> str`

Return `text` with each word capitalised: the first letter of every word in uppercase and the remaining
letters in lowercase. Whitespace (spaces, tabs, newlines) is kept exactly as it appears in the input,
including runs of several spaces and leading or trailing whitespace.

Examples:

```
title_case("hello world")        == "Hello World"
title_case("the QUICK brown fox") == "The Quick Brown Fox"
title_case("  two  spaces ")     == "  Two  Spaces "
```
