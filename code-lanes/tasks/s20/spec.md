# render_template

Write `render_template(template: str, variables: dict) -> str` that substitutes `{{name}}` tags.

- A tag is `{{`, optional whitespace, a name, optional whitespace, `}}`. A name is one or more identifiers (`[A-Za-z_][A-Za-z0-9_]*`) joined by `.`; a dotted name looks up nested dicts (`user.name` is `variables["user"]["name"]`). The tag is replaced by `str()` of the value found.
- The tag ends at the first `}}` after its `{{`.
- Escaping: a backslash immediately before `{{` is removed and the `{{` is kept as literal text (it does not start a tag). Scanning is left to right, so in `\\{{x}}` (two backslashes) the first backslash is literal text and the second escapes the `{{`. A backslash anywhere else is literal. A `}}` outside a tag is literal.
- Everything else is copied unchanged.

Errors:
- `KeyError` if a name (or any part of a dotted name) is missing, or a dotted lookup meets a non-dict.
- `ValueError` if a `{{` that is not escaped has no later `}}`, or the text between the braces is not a valid name (empty, spaces inside, bad characters).

Examples:
```
render_template("Hi {{ name }}!", {"name": "Ann"})          == "Hi Ann!"
render_template("{{a.b}}+{{a.c}}", {"a": {"b": 1, "c": 2}}) == "1+2"
render_template("\\{{x}} {{x}}", {"x": 5})                   == "{{x}} 5"
render_template("{{ nope }}", {})                           -> KeyError
```
