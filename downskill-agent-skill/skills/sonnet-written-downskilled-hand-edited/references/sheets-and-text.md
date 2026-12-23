# sheet, write, outline, calc

## sheet: one table
```
---
app: sheet
title: Stall takings
chart: bar
---
Item | Qty:number | Price:money | Total:money
--- | --- | --- | ---
Jam | 4 | 6 | =B1*C1
Bread | 10 | 3.5 | =B2*C2
Sum |  |  | =SUM(D1:D2)
```
- **Row 1 is the first data row**; the header is not counted.
- Numbers bare (`1200`, not `$1,200`); the column type shows the symbol. Types: `text number money money(EUR) percent date check`.
- **A `percent` cell typed `8` shows 8% and counts as 0.08 in formulas**: write `=B1*C1`, never `/100`. A formula in a percent column gives the fraction too (`=C1/D1`).
- A model: put every given number, rates included, in a cell of its own and refer to it; no given number inside a formula. One column has one type, so a rate gets its own `percent` column, blank in the other rows.
- Functions: SUM AVG MIN MAX COUNT MEDIAN PRODUCT SUMIF COUNTIF IF AND OR NOT ROUND ROUNDUP ROUNDDOWN INT ABS SQRT MOD TODAY DATE YEAR MONTH DAY WEEKDAY DAYS EDATE WORKDAYS PMT FV PV NPV IRR.
- `chart: bar|line|pie|sankey`. The first column is labels and every numeric column is a series, so a total row or extra numeric column is charted too; leave them out of a charted table. Sankey columns: `From | To | Amount`.
- One table only; at most 26 columns.

## write: rich text
`# Title {.title}`, `##` headings, paragraphs, `-`/`1.` lists, `- [ ]` tasks, `> ` quotes, `^[footnote]`, `{.center}`/`{.right}` after a block. `---` is a **page break**; a horizontal line is `--- {.rule}`. Head: `paper: a4`, `look: serif|mono|mixed|inverse|book|news`. No images or HTML. A table takes formulas as in sheet; its chart goes on a line right under it: `{chart=bar}`. An invoice has head keys `from`, `to` (parts split by ` | `), `number`, `date`, `due`, `currency`, `terms`, then the table.

## outline
```
---
app: outline
statuses: TODO=red, DOING=yellow, DONE=green
---
- Launch
  - Pricing {status=DOING due=2027-02-01}
  - [ ] Press list
```
Cross-link: `~ Pricing -> Press list: informs`.

## calc
One expression a line, as one paragraph (no bullets, no blank lines); `name = expr` can be reused.
```
---
app: calc
---
rent = 1800
share = rent / 3
```
With head `mode: graph`, each line is a curve in x (`x^2 / 10`); `x from -6 to 6` sets the range.
