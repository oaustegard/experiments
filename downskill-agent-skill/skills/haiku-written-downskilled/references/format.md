# TLO text: what every app reads

A document is a head (optional `key: value` lines between two `---` lines) and a body (Markdown with additions).
A `.tlo` file is this text. Its `app:` head key names the app.

## Blocks

| Write | It is |
|---|---|
| `# Words` … `###### Words` | a heading, level 1 to 6 |
| a line of words | a paragraph; a line break inside it is kept |
| `- item`, `1. item` | a list; nest a child by two spaces |
| `- [ ] item`, `- [x] item` | a task, open or done |
| `> words` | a quote; in a deck it is a speaker's note |
| `---` alone | a break: a slide in a deck, a page in a write |
| `--- {.rule}` | a horizontal rule that breaks nothing (write) |
| `a \| b` table, then `--- \| ---`, then rows | a table; outer pipes are optional; a header cell `Name:type` gives the column type |
| ` ```app ` … ` ``` ` | another document, drawn by its app where it sits (`sheet`, `diagram`, `cal`, `draw`, `trip`, …) |
| `~ A -> B: label` | a connection (`->`, `<-`, `<->`, `--`); the ends name things by their words |
| `{.class key=value}` at a block's end | attributes |

Column types in a table header: `Name:number`, `money`, `percent`, `date`, `time`, `check`, `url`, `option`
(one of a few words), `name` (the cell names the cell to its right for formulas), `text` (the default).

Empty paragraph: `<br>`.

## Words

`**bold**`, `*italic*`, `++underline++`, `~~strike~~`, `==highlight==`, `` `code` ``, `:icon-name:` (an icon
inline), `[words](address)` (a link), `^[a footnote]`. Escape a mark that should be plain with `\`, for example `\*`.

## Dropped or not drawn (accepted, but nothing appears)

- `![alt](address)` pictures: read as the words `!` and a link. No picture kind exists.
- HTML, embeds and iframes: not supported.
- Nothing is fetched from another site; a web address is just words.
- Bullets beside a fenced document in a deck: not drawn.
- An unescaped comma in a Venn or seating list starts a new thing, even inside a number (see diagram.md).
- In a deck, a chart the grader accepts is a `sheet` fence with `chart:` in its head (a bare table with `{chart=...}` is drawn by the app but not counted).
- A chart value with a symbol or unit (`$340`, `340 units`) is not a plain number.

## Head keys shared by apps

`app` (required in a `.tlo`), `title`, `by`, `created`. Each app's own keys are in its reference.
