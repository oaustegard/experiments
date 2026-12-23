# Drawing Tool (draw)

A table of shapes. Positions and sizes are in 8-pixel grid units, and the page is **80 units wide and 50 high**. X and
Y are a shape's top left corner.

- For every shape, X + W is at most 80 and Y + H at most 50. If a row of shapes does not fit, start a second row.
- Leave at least 6 units between joined shapes, more where the arrow has a label.
- An arrow runs straight between its two shapes: place them so no other shape lies between.

```
---
title: How an order is taken
alt: A phone sends an order to a shop, which reads it from the ledger.
---
Kind | X | Y | W | H | Style | Label
--- | --- | --- | --- | --- | --- | ---
o | 4 | 6 | 16 | 8 | 1b | Phone
o | 32 | 6 | 16 | 8 | 1b | Shop
c | 60 | 5 | 14 | 10 | 1g | Ledger
k | 0 | 1 | 0 | 0 | 0 | orders
k | 1 | 2 | 0 | 0 | 0 | reads
```

- Kinds: `r` rectangle, `o` rounded box, `e` ellipse, `d` diamond, `h` hexagon, `p` parallelogram, `c` cylinder,
  `n` note, `t` text, `i` icon (its label is the icon's name), `l` line, `a` arrow, `v` any shape, `w` a stroke,
  `k` arrow joining two shapes, `j` line joining two shapes.
- A join's X and Y are the **row numbers** of the two shapes it joins, counted from 0 over all rows of the table
  (so the first shape row is 0). In the example, `k | 0 | 1` joins Phone and Shop.
- `Rot` column: whole degrees clockwise, only while a shape is turned.
- Head `alt:` describes the drawing in words, for a reader who cannot see it.
- Pixel art: head `grid: 8` (or 16, 32, 64) and one paragraph of letters, a line a row: `a` to `h` are the inks, `.` is clear.
- A background pattern: head `tile:`.
- Style: the fill (`0`, `1` or `2`), then optionally a colour: `r` red, `o` orange, `g` green, `b` blue, `p` purple
  (none is black). Any kind of shape takes any style.
