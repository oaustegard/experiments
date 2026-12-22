// Monsters mode rules. maze = {n, cell, walls, dist, far, start, exit, pickups}. Cell k = y * n + x. R() is random in [0, 1).
/** Centre {x, y} of cell k: ((k % n) + 0.5) * cell, (floor(k / n) + 0.5) * cell. */
export function centre(maze, k)
/** Index of the cell that contains the point maze.exit {x, y}. */
export function exitCell(maze)
/** Open neighbours of k. walls[k] & 1 closes k's right side, & 2 its lower side; its left and upper sides are closed by the bits of the cell there. */
export function neighbors(maze, k)
/** Array: corridor distance from k to every cell. */
export function bfs(maze, k)
/** Set of cells to keep empty: 0, the exit cell, every pickups[i].k. */
export function reserved(maze)
/** New array: items in random order. */
export function shuffle(items, R)
/** 1 + level random distinct cells, not reserved, with maze.dist[k] >= 0.4 * maze.far. Dead ends (one neighbour) first, then others to make up the number. */
export function placeDens(maze, level, R)
/** Math.round(0.08 * n * n) pits {k, x, y, r} in random distinct cells, not reserved, not in the array avoid, not with 4 neighbours. r = 0.22 * cell. (x, y) is the cell's centre moved 0.18 * cell straight toward a side with no open neighbour. */
export function placePits(maze, R, avoid)
/** One {k, x, y, from: -1, to: k} per den, at its centre. k: last centre reached; to: cell it walks to; from: cell before k. */
export function makeMonsters(maze, dens)
/** Where a monster at m.k goes next; dist = bfs from the player. 0 away: m.k. Up to 5 away: a neighbour nearer the player. Else a random neighbour except m.from, unless that is the only one. */
export function nextCell(maze, m, dist, R)
/** Mutates monsters. Monster i moves only if light[i] is a number <= 0.02. It walks (0.5 + 0.1 * level) * dt * cell this step, in straight lines from centre to centre: on reaching m.to, set from and k, pick a new m.to with nextCell and spend what is left. Stops if nextCell returns m.k. */
export function stepMonsters(monsters, maze, playerCell, light, dt, level, R)
/** game = {player: {x, y}, lives}. Returns {caught: false}, or {caught: true, reason}: "monster" if one is within 0.35 * cell of the player, "pit" if the player is within a pit's r. A catch takes a life and puts a copy of maze.start in game.player. */
export function checkCaught(game, maze, monsters, pits)
