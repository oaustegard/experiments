# Word Processor (write)

Rich text. The first heading is the title when it is `# Words {.title}`.

```
---
app: write
title: Office move memo
look: serif
---
# Office move memo {.title}

## What changes

- The team moves on **Monday 6 November**.
- Keep your desk clear by Friday.

- [ ] Pack the drawers
- [x] Ask for boxes

> Questions go to the office manager.
```

Head keys: `look:` (`serif`, `mono`, `mixed`, `inverse`, `book`, `news`; sans if absent), `paper: a4` (letter if
absent in North America). Page break is `---` alone; a horizontal rule is `--- {.rule}`.

Alignment: `{.center}`, `{.right}`, `{.justify}` after a block.

A table: header with types, separator, rows. A money column takes bare numbers; a formula starts with `=`
(`=B1*D1`), rows counted from the first data row.

A chart or diagram inside the text is a fence: ` ```sheet ` (with its own head) or ` ```diagram ` (with its
`kind:`). A footnote is `^[the note]` placed right after its sentence.
