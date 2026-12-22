// lantern-maze/web/monsters.js: the monster, den and pit rules of Lantern Maze. Pure functions over plain data:
// maze is what makeMaze() in web/game.js returns (n, cell, walls, rects, dist, far, start, exit, pickups);
// dens are dead ends, pits are holes, monsters walk cell to cell. Scene units: one cell = maze.cell.
// No DOM, no GPU, no imports.

const SPEED = 0.5;          // cells per second at level 0; +0.1 per level
const STEPK = 0.1;
const FROZEN = 0.02;        // light at or below which a monster freezes in place
const CHASE = 5;            // corridor cells of the player within which a monster chases

export const exitCell = (maze) =>
  Math.floor(maze.exit.y / maze.cell) * maze.n + Math.floor(maze.exit.x / maze.cell);

export function neighbors(maze, k) {
  const n = maze.n, x = k % n, y = Math.floor(k / n), out = [];
  if (x < n - 1 && !(maze.walls[k] & 1)) out.push(k + 1);
  if (x > 0 && !(maze.walls[k - 1] & 1)) out.push(k - 1);
  if (y < n - 1 && !(maze.walls[k] & 2)) out.push(k + n);
  if (y > 0 && !(maze.walls[k - n] & 2)) out.push(k - n);
  return out;
}

export function bfs(maze, k) {
  const n = maze.n, dist = new Int32Array(n * n).fill(-1);
  dist[k] = 0;
  const q = [k];
  for (let i = 0; i < q.length; i++) {
    const c = q[i], d = dist[c] + 1;
    for (const j of neighbors(maze, c)) if (dist[j] < 0) { dist[j] = d; q.push(j); }
  }
  return dist;
}

// ------------------------------------------------------------------------------------------------ placement

export function placeDens(maze, level, R) {
  const n = maze.n, need = 1 + level, far = 0.4 * maze.far;
  const bad = new Set([0, exitCell(maze)]);
  for (const p of maze.pickups) bad.add(p.k);
  const cands = [], dead = [];
  for (let k = 0; k < n * n; k++) {
    if (maze.dist[k] < far || maze.dist[k] < 0 || bad.has(k)) continue;
    cands.push(k);
    if (neighbors(maze, k).length === 1) dead.push(k);
  }
  const pool = dead.length >= need ? dead : cands;   // dead ends first, fall back to any free cell
  const out = [];
  while (out.length < need && pool.length) {
    const i = Math.floor(R() * pool.length);
    const k = pool.splice(i, 1)[0];
    out.push(k);
  }
  return out;
}

// a pit is a hole r = 0.22 cells, centred 0.18 cells from the cell centre toward a walled side; cells with
// all four sides open are skipped, so the player always has room beside the hole to step around it.
export function placePits(maze, R, avoid) {
  const n = maze.n, c = maze.cell, bad = new Set([0, exitCell(maze)]);
  for (const p of maze.pickups) bad.add(p.k);
  for (const k of avoid) bad.add(k);
  const want = Math.round(0.08 * n * n);
  const out = [];
  for (let tries = 0; out.length < want && tries < 200 + 40 * want; tries++) {
    const k = Math.floor(R() * n * n);
    if (bad.has(k) || out.some((p) => p.k === k)) continue;
    if (neighbors(maze, k).length === 4) continue;
    const p = makePit(maze, k, c, R);
    if (p) out.push(p);
  }
  return out;
}

function makePit(maze, k, c, R) {
  const n = maze.n, x = k % n, y = Math.floor(k / n);
  const walled = [];
  if (maze.walls[k] & 1) walled.push(k + 1);
  if (maze.walls[k - 1] & 1) walled.push(k - 1);
  if (maze.walls[k] & 2) walled.push(k + n);
  if (maze.walls[k - n] & 2) walled.push(k - n);
  if (!walled.length) return null;   // all four sides open: the cell is skipped
  const side = walled[Math.floor(R() * walled.length)];
  const dx = side === k + 1 ? 0.18 * c : side === k - 1 ? -0.18 * c : 0;
  const dy = side === k + n ? 0.18 * c : side === k - n ? -0.18 * c : 0;
  return { k, x: (x + 0.5) * c + dx, y: (y + 0.5) * c + dy, r: 0.22 * c };
}

// ------------------------------------------------------------------------------------------------ monsters

export function makeMonsters(maze, dens) {
  return dens.map((k) => {
    const x = ((k % maze.n) + 0.5) * maze.cell;
    const y = (Math.floor(k / maze.n) + 0.5) * maze.cell;
    return { k, x, y, prev: k, nk: null };
  });
}

export function stepMonsters(monsters, maze, playerCell, light, dt, level, R) {
  const c = maze.cell, step = (SPEED + STEPK * level) * dt * c;
  const dist = playerCell >= 0 ? bfs(maze, playerCell) : null;
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i];
    if (typeof light[i] !== "number" || light[i] > FROZEN) continue;   // frozen: lit or unread
    walk(m, maze, step, R, dist && dist[m.k] >= 0 && dist[m.k] <= CHASE ? dist : null);
  }
}

function walk(m, maze, step, R, chase) {
  for (;;) {
    if (m.nk === null) {
      const opts = neighbors(maze, m.k);
      if (!opts.length) return;
      if (chase) {
        let best = opts[0];
        for (const j of opts) {
          if (chase[j] < chase[best]) best = j;
          else if (chase[j] === chase[best] && R() < 0.5) best = j;
        }
        m.nk = best;
      } else if (opts.length === 1) {
        m.nk = opts[0];   // dead end: the only way is back
      } else {
        const away = opts.filter((o) => o !== m.prev);
        const pool = away.length ? away : opts;
        m.nk = pool[Math.floor(R() * pool.length)];
      }
    }
    const kk = m.nk, n = maze.n;
    const tx = ((kk % n) + 0.5) * maze.cell, ty = (Math.floor(kk / n) + 0.5) * maze.cell;
    const rem = Math.hypot(tx - m.x, ty - m.y);
    if (rem > step) { m.x += (tx - m.x) / rem * step; m.y += (ty - m.y) / rem * step; return; }
    m.x = tx; m.y = ty; step -= rem;
    m.prev = m.k; m.k = kk; m.nk = null;
    if (step <= 0) return;
  }
}

// ------------------------------------------------------------------------------------------------ catching

export function checkCaught(game, maze, monsters, pits) {
  const c = maze.cell, p = game.player;
  for (const m of monsters) if (Math.hypot(m.x - p.x, m.y - p.y) <= 0.35 * c) return hurt(game, maze, "monster");
  for (const h of pits || []) if (Math.hypot(p.x - h.x, p.y - h.y) <= h.r) return hurt(game, maze, "pit");
  return { caught: false };
}

function hurt(game, maze, why) {
  game.lives -= 1;
  game.player.x = maze.start.x;
  game.player.y = maze.start.y;
  return { caught: true, reason: why };
}
