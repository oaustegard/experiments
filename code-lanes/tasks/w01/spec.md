# csvJoinRow

```swift
func csvJoinRow(_ fields: [String]) -> String
```

Join `fields` into one CSV record (no trailing newline), escaping each field.

Rules:
- A field must be quoted if it contains a comma, a double quote, a line feed (U+000A) or a carriage return (U+000D). Test this on **Unicode scalars**, not Characters, so a field containing `"\r\n"` is quoted.
- A quoted field is wrapped in double quotes, and every double quote inside it is doubled (again by Unicode scalar, so a `"` followed by a combining mark is still a double quote to double).
- All other fields are emitted unchanged. Spaces, tabs and semicolons do not force quoting; an empty field is emitted as nothing.
- Fields are joined with a single comma.
- An empty array gives `""`.
- Special case: an array holding exactly one field that is the empty string gives `"\"\""` (two double quote characters), so the record is not blank.

Examples:
- `csvJoinRow(["a", "b,c", "d"])` returns `a,"b,c",d`
- `csvJoinRow(["say \"hi\""])` returns `"say ""hi"""`
- `csvJoinRow(["x", ""])` returns `x,`
