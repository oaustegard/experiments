# Monsters API contract (for the lanes)

The rules live in plain ES modules with no DOM and no GPU. Scene units: the maze spans 0..1 on both axes;
`maze.cell = 1 / maze.n`; cell `k` has column `k % n`, row `Math.floor(k / n)` and centre
`((k % n) + 0.5) * cell, (Math.floor(k / n) + 0.5) * cell`. `maze` is what `makeMaze(n, seed)` in
`web/maze.js` returns (`n, cell, walls, dist, far, start, exit, pickups`; `pickups[i].k` is a cell index;
walls[k] bit 1 = wall east of k, bit 2 = wall south of k). Levels use n = [7, 9, 11, 13, 15, 17][level - 1].
`R` is a random function from `rng(seed)` in `web/maze.js`.

## web/monsters_place.js
- `export function exitCell(maze)`: the cell index of maze.exit.
- `export function neighbors(maze, k)`: array of cell indices reachable from k through an open side.
- `export function bfs(maze, k)`: Int32Array of corridor distances from cell k (-1 if unreachable).
- `export function placeDens(maze, level, R)`: array of 1 + level cell indices, all dead ends (one open
  neighbor), with `maze.dist[k] >= 0.4 * maze.far`, never 0, the exit or a pickup cell, no repeats. If there
  are not enough, return as many as exist.
- `export function placePits(maze, R, avoid = [])`: about 8% of cells (Math.round(0.08 * n * n)), never cell
  0, the exit, a pickup cell or a cell in `avoid`, no repeats. Each pit is
  `{ k, x, y, r }` with r = 0.22 * cell and (x, y) the cell centre moved 0.18 * cell to one side,
  perpendicular to an open side of the cell (choose the side with R), so a player can pass beside it.
- `export function makeMonsters(maze, dens)`: one monster per den:
  `{ k, x, y, from: k, to: k, t: 1, prev: -1 }` at the den's centre (t is progress from `from` to `to`).

## web/monsters_move.js
- `export const FREEZE = 0.02`: light above this freezes a monster.
- `export const speed = (level) => 0.5 + 0.1 * level` (cells per second).
- `export function stepMonsters(monsters, maze, playerK, light, dt, level, R)`: mutates and returns
  `monsters`. `light[i]` is the light at monster i (a number) or undefined when there is no reading yet;
  a monster with undefined light or light > FREEZE does not move at all. Otherwise it advances `t` by
  `speed(level) * dt`; when t reaches 1 it arrives at `to` (set k = to, prev = from) and picks the next cell:
  if `bfs(maze, playerK)[k] <= 5` it steps to the neighbor with the smallest distance to the player;
  otherwise a random neighbor other than `prev` (prev only if it is the only one). x, y interpolate between
  the centres of `from` and `to`.
- `export function checkCaught(game, maze, monsters, pits)`: `game` is `{ player: { x, y }, lives }`. If any
  monster is within 0.35 * cell of the player, or the player's centre is inside any pit or den hole
  (distance < pit.r), set `game.lives -= 1`, move the player to `maze.start` and return
  `{ caught: true, reason: "monster" | "pit" }`; else return `{ caught: false }`.

## web/monsters.js
Re-exports everything from monsters_place.js and monsters_move.js. Dens are holes too: callers pass
`pits.concat(dens.map(k => ({ k, x, y, r: 0.22 * cell })))` (den hole at the cell centre) to checkCaught.

## run/monsters_test.mjs
Plain `node` with node:assert, importing ../web/maze.js and ../web/monsters.js. Prints `ok N checks` on
success and exits 1 on any failure.
