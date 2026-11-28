# normalize_path

Write `normalize_path(path: str) -> str` that lexically normalises a POSIX-style path, without touching the filesystem.

- Split on `/`. Empty segments (from `//` or a trailing `/`) and `.` segments are dropped.
- A `..` segment removes the previous kept segment, if there is one and it is not itself a kept `..`.
- If the path is absolute (starts with `/`), the result starts with `/`; a `..` that would go above the root is dropped (`/..` is `/`). Any number of leading slashes counts as one root.
- If the path is relative, a `..` with nothing to remove is kept (`../a`, `a/../..` is `..`).
- The result has no trailing slash, except that the root itself is `/`. A relative path that reduces to nothing is `.`.
- Segments such as `...` or `.hidden` are ordinary names.

Examples:
```
normalize_path("/a//b/./c/../d/")  == "/a/b/d"
normalize_path("a/../../b")        == "../b"
normalize_path("")                 == "."
normalize_path("//..")             == "/"
```
