# draw, anim, trip

## draw: a table of shapes
```
---
app: draw
alt: An order goes to the kitchen.
---
Kind | X | Y | W | H | Style | Label
--- | --- | --- | --- | --- | --- | ---
o | 4 | 6 | 16 | 8 | 1b | Order
d | 32 | 4 | 16 | 12 | 1g | In stock?
k | 0 | 1 | 0 | 0 | 0 | check
```
- Units are 8px; the page is about 80 × 50. `|` cannot appear in a cell; a label's second line is written `Name \| detail`.
- Kinds: `r` rectangle, `o` rounded, `e` ellipse, `d` diamond, `h` hexagon, `p` parallelogram, `c` cylinder, `n` note, `t` text, `i` icon (label = icon name), `l` line, `a` arrow, `k` joining arrow, `j` joining line.
- `l`/`a`: X,Y is the start and W,H the offset to the end.
- `k`/`j`: **X and Y are the row numbers of the two shapes, counting data rows from 0** (joins count as rows too). W and H are 0.
- Style: fill `0` none, `1` tint, `2` solid; then optional colour letter (`b` blue, `g` green, `r` red, `o` orange, `p` purple); then optional size digit (`1b4`).
- Turned shapes: add a `Rot` column in degrees.
- Pixel art: head `grid: 16`, body one paragraph of 16 lines of 16 letters (`a`–`h` inks, `.` clear).

## anim
A draw table, then a second table. Head `frames: 24`, `fps: 8`, `loop: bounce` (or `once`).
```
Shape | Keys
--- | ---
0 | 0,0,0,0,1,0; 23,200,0,0,1,0
```
Shape is the row number from 0; a key is `frame,dx,dy,depth,size,spin`, dx/dy in pixels from the drawn place.

## trip
```
---
app: trip
units: km
---
Place | Lat:number | Lon:number | Note
--- | --- | --- | ---
Lisbon | 38.7223 | -9.1393 | Start
Porto | 41.1579 | -8.6291 | Two nights
```
Every stop needs decimal coordinates (there is no geocoding). `route: dots` for unconnected places; `units: km|miles`.
