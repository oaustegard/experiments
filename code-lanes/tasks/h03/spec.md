# split_path

`split_path(path: str) -> list[str]`

Split a slash-separated path string into its components, in order, as a list of strings. The separator is
`/`. Components are returned exactly as written (no case change, no trimming, `.` and `..` are ordinary
components).

Examples:

```
split_path("usr/local/bin")  == ["usr", "local", "bin"]
split_path("a/b")            == ["a", "b"]
split_path("single")         == ["single"]
```
