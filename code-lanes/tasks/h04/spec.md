# dedupe_emails

`dedupe_emails(emails: list[str]) -> list[str]`

Remove duplicate email addresses from a list. Keep the first occurrence of each address and preserve the
original order of the survivors. Return a new list; do not modify the input. Addresses contain no surrounding
whitespace.

Examples:

```
dedupe_emails(["a@x.com", "b@x.com", "a@x.com"])  == ["a@x.com", "b@x.com"]
dedupe_emails(["z@y.org"])                        == ["z@y.org"]
dedupe_emails([])                                 == []
```
