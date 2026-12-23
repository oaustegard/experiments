# Animator (anim)

A drawing (see draw.md for the table) plus a second table of motion keys.

```
---
title: Bounce
frames: 12
fps: 12
loop: bounce
alt: A red ball drops to the floor and bounces back up.
---
Kind | X | Y | W | H | Style | Label
--- | --- | --- | --- | --- | --- | ---
e | 36 | 4 | 8 | 8 | 2r |
e | 34 | 44 | 12 | 2 | 1 |

Shape | Keys
--- | ---
0 | 0,0,0,0,1,0; 6,0,40,0,1,0; 11,0,0,0,1,0
```

- Head: `frames:` (the number of frames), `fps:`, `loop:` (`once`, a number, or `bounce`), `alt:`.
- `Shape` is the shape's row number in the drawing table, counted from 0.
- Keys: `frame,dx,dy,depth,size,spin` separated by `; `, and an optional seventh item names an effect (letters).
  Each key sets the shape at that frame; frames between two keys are filled in. `dx,dy` are pixel offsets from the
  shape's place in the table, `depth` the stacking, `size` a factor (1 is normal), `spin` degrees.
