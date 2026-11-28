# convert_case

Write `convert_case(s: str, style: str) -> str` converting an identifier-like string between naming styles.

**Splitting into words.** Characters other than ASCII letters and digits are separators (they are dropped). Within a run of letters/digits, a new word also starts at an uppercase letter `C` when either (a) the previous character is a lowercase letter or a digit, or (b) the previous character is uppercase and the next character is lowercase. Digits stay attached to the word before them; a digit never starts a word by itself unless it follows a separator or starts the string.

**Styles.** All words are lowercased first, then:

- `"snake"`: joined by `_`
- `"kebab"`: joined by `-`
- `"camel"`: first word lowercase, each later word capitalised (first letter upper, rest lower), joined with no separator
- `"pascal"`: every word capitalised, no separator

If there are no words the result is `""`. Raise `ValueError` for any other `style`.

Examples:
```
convert_case("getHTTPResponse", "snake")     == "get_http_response"
convert_case("XMLHttpRequest", "kebab")      == "xml-http-request"
convert_case("user_id-42 value", "camel")    == "userId42Value"
convert_case("base64Encode", "pascal")       == "Base64Encode"
```
