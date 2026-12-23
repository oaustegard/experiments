# Trip Planner (trip)

A table of places in order: `Place | Lat:number | Lon:number | Note`. Coordinates are decimal degrees.

```
---
units: km
---
Place | Lat:number | Lon:number | Note
--- | --- | --- | ---
Lisbon | 38.7223 | -9.1393 | Start at the castle
Sintra | 38.7980 | -9.3903 | Palace, half a day
```

- Head `units:` is `km` or `miles` (driving hours when absent).
- Head `route: dots` draws the places as dots, with no route between them.
- Write the coordinates as bare numbers; a comma or a letter in them is not a number.
