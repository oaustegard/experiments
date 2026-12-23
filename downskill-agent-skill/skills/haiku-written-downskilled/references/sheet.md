# Spreadsheet

One table is the sheet. Its head may hold `title:`, `chart:` and `lock:`.

```
---
title: Ticket sales
chart: bar
---
Team | Tickets sold:number | Price:money
--- | --- | ---
Blue | 52 | 12
Green | 61 | 12
Total | =SUM(B1:B2) | =AVERAGE(C1:C2)
```

## Columns and cells

- Header cells: `Name` or `Name:type`. Types: `number`, `money`, `percent`, `date` (`2028-01-31`), `time`,
  `check` (`x` for yes, blank for no), `url`, `option` (one of a few words), `name` (see formulas), `text` (default).
- Write a money cell as a bare number (`1200`, `17.40`). The column type shows the currency. Do not write `$1,200`.
- Rows are numbered from the first data row: row 1 is the first row under the separator. Columns are A to Z, at
  most 26.
- A cell starting with `=` is a formula. Use cell references (`=B1*C1`, `=SUM(B1:B3)`), the functions
  `SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `ROUND`, `IF`, `AND`, `OR`, `SUMIF`, `COUNTIF`, `PMT`, `TODAY()`, and `+ - * /`.
- In a `percent` column `12.5` means 12.5%, so a formula multiplies by the cell as it is, with no `/100`.
- A `name` column gives each row a word: the word in a `Name:name` cell names the value in the cell to its right.
  A formula uses that word in lower case: `Unit:name | Amount:number` with the row `Miles | 26.2`, then
  `=ROUND(miles*1.609344, 2)`.

## Charts

`chart:` in the head is `bar`, `line`, `pie`, or `sankey`. Bar, line and pie read the first column as labels and
the other columns as series of bare numbers. Sankey reads rows of `From | To | Amount`.

## Locking

`lock: C1:C6, E7` in the head: cells a reader should leave alone (a model's formulas).
