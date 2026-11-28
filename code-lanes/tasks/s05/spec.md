# parse_ini

Write `parse_ini(text: str) -> dict` parsing INI-style configuration into nested dicts of strings.

Split `text` on `\n`. For each line, strip surrounding whitespace, then:

- Empty lines, and lines starting with `;` or `#`, are ignored.
- `[a.b.c]` starts a section. The name is stripped of whitespace and split on `.`; each part is stripped; the section is the dict at `result["a"]["b"]["c"]`, created (with parents) as needed. Re-opening a section continues it. Keys before any section go into the top-level dict.
- Otherwise the line is `key = value`: split on the first `=`; strip key and value. If the value starts and ends with `"` and has length >= 2, remove that pair of quotes (inner whitespace is kept). Values are always strings. A later duplicate key overwrites the earlier one. There are no inline comments.

Raise `ValueError` for: a line starting with `[` that does not end with `]`; a section name that is empty or has an empty part (`[]`, `[a..b]`); a non-comment line without `=`; an empty key; a section path that passes through a key already holding a string value, or a key assignment whose key is already a section.

Example:
```
parse_ini("""
name = demo
[db.primary]
host = "  localhost "
port=5432
; note
[db]
user = x
""") == {"name": "demo",
         "db": {"primary": {"host": "  localhost ", "port": "5432"}, "user": "x"}}
```
