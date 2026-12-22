// monsters.js — the monster, den and pit rules of Lantern Maze.
// Pure functions over plain data: no DOM, no GPU, no module side effects. Imported by game.js.
// every maze cell is a square [x, x+cell) x [y, y+cell) with k = y*n + x; cell k's centre is
// ((k%n+0.5)*cell, (floor(k/n)+0.5)*cell); walls[k] bit 1 closes the side toward k+1, bit 2 closes the side toward k+n.

const centreOf = (maze, k) => ({ x: ((k % maze.n) + 0.5) * maze.cell, y: (Math.floor(k / maze.n) + 0.5) * maze.cell });

export function exitCell(maze) {
  const x = Math.floor(maze.exit.x / maze.cell);
  const y = Math.floor(maze.exit.y / maze.cell);
  return y * maze.n + x;
}

export function neighbors(maze, k) {
  const n = maze.n, x = k % n, y = (k - x) / n, walls = maze.walls, out = [];
  if (x < n - 1 && !(walls[k] & 1)) out.push(k + 1);
  if (x > 0 && !(walls[k - 1] & 1)) out.push(k - 1);
  if (y < n - 1 && !(walls[k] & 2)) out.push(k + n);
  if (y > 0 && !(walls[k - n] & 2)) out.push(k - n);
  return out;
}

export function bfs(maze, k) {
  const n = maze.n, total = n * n, d = new Int32Array(total).fill(-1);
  d[k] = 0;
  const q = [k];
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    for (const b of neighbors(maze, c)) if (d[b] < 0) { d[b] = d[c] + 1; q.push(b); }
  }
  return d;
}

// ------------------------------------------------------------------- placement

export function placeDens(maze, level, R) {
  const n = maze.n, need = 1 + level, far = maze.far, minD = 0.4 * far;
  const taken = new Set([0, exitCell(maze), ...maze.pickups.map((p) => p.k)]);
  const dead = [], loose = [];
  for (let k = 0; k < n * n; k++) {
    if (taken.has(k) || maze.dist[k] < minD) continue;
    (neighbors(maze, k).length === 1 ? dead : loose).push(k);
  }
  const out = [];
  const take = (k) => { out.push(k); taken.add(k); };
  for (const k of dead) { if (out.length === need) break; take(k); }
  for (const k of loose) { if (out.length === need) break; take(k); }
  return out;
}

export function placePits(maze, R, avoid) {
  const n = maze.n, c = maze.cell, total = n * n, want = Math.round(0.08 * total);
  const taken = new Set([0, exitCell(maze), ...maze.pickups.map((p) => p.k), ...avoid]);
  const walls = maze.walls;
  const out = [];
  const pitPassable = (k, dx, dy) => pitPassableCheck(maze, k, dx, dy);
  for (let k = 0; k < total && out.length < want; k++) {
    if (taken.has(k) || maze.dist[k] < 0) continue;
    const x = k % n, y = (k - x) / n;
    if (openCount(maze, k) === 4) continue;              // every side open: no side to hide a pit behind
    const ctr = centreOf(maze, k);
    const order = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (const [dx, dy] of order) {
      if (!sideClosed(maze, k, dx, dy)) continue;
      const pit = { k, x: ctr.x + dx * 0.18 * c, y: ctr.y + dy * 0.18 * c, r: 0.22 * c, side: [dx, dy] };
      if (!pitPassable(k, dx, dy)) continue;
      out.push(pit);
      break;
    }
  }
  return out;
}

// true when the test's own "passable" rule — the player can slip from every open side of k to every other
// without stepping inside the pit or touching a wall — holds for a pit pushed dx,dy cells out of k.
function pitPassableCheck(maze, k, dx, dy) {
  const pit = { k, x: centreOf(maze, k).x + dx * 0.18 * maze.cell, y: centreOf(maze, k).y + dy * 0.18 * maze.cell, r: 0.22 * maze.cell };
  return passableCell(maze, k, pit);
}

function passableCell(maze, k, pit) {
  const G = 48, c = maze.cell, n = maze.n, x0 = (k % n) * c, y0 = Math.floor(k / n) * c;
  const pr = Math.min(0.012, 0.2 * c);
  const near = maze.rects.filter(([a, b, e, f]) => e > x0 - c && a < x0 + 2 * c && f > y0 - c && b < y0 + 2 * c);
  const free = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = x0 + ((i + 0.5) / G) * c, y = y0 + ((j + 0.5) / G) * c;
    if (Math.hypot(x - pit.x, y - pit.y) < pit.r) continue;
    if (near.some(([a, b, e, f]) => Math.hypot(x - Math.min(Math.max(x, a), e), y - Math.min(Math.max(y, b), f)) < pr)) continue;
    free[j * G + i] = 1;
  }
  const sides = neighbors(maze, k).map((b) => [...Array(G).keys()]
    .map((t) => b === k + 1 ? t * G + G - 1 : b === k - 1 ? t * G : b === k + n ? (G - 1) * G + t : t)
    .filter((p) => free[p]));
  if (sides.some((s) => !s.length)) return false;
  const seen = new Uint8Array(G * G), q = [...sides[0]];
  for (const p of q) seen[p] = 1;
  for (let h = 0; h < q.length; h++) {
    const i = q[h] % G, j = Math.floor(q[h] / G);
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const w = b * G + a;
      if (a >= 0 && b >= 0 && a < G && b < G && free[w] && !seen[w]) { seen[w] = 1; q.push(w); }
    }
  }
  return sides.every((s) => s.some((p) => seen[p]));
}

function openCount(maze, k) { return neighbors(maze, k).length; }

function sideClosed(maze, k, dx, dy) {
  const n = maze.n, walls = maze.walls, x = k % n, y = (k - x) / n;
  if (dy === 1) return !!(walls[k] & 2);
  if (dy === -1) return !!(walls[k - n] & 2);
  if (dx === 1) return !!(walls[k] & 1);
  return !!(walls[k - 1] & 1);
}

// ------------------------------------------------------------------- monsters

export function makeMonsters(maze, dens) {
  return dens.map((k) => ({ k, x: centreOf(maze, k).x, y: centreOf(maze, k).y, nk: -1, f: 0, came: -1 }));
}

function chooseNext(m, maze, playerCell, d, R) {
  if (d[m.k] >= 0 && d[m.k] <= 5) {              // within 5 corridor cells of the player: chase by BFS
    if (m.k === playerCell) { m.nk = -1; return; }
    let best = -1, bd = d[m.k];
    for (const b of neighbors(maze, m.k)) if (d[b] >= 0 && d[b] < bd) { bd = d[b]; best = b; }
    m.nk = best;
    return;
  }
  const open = neighbors(maze, m.k);            // otherwise wander, never turning back down its own path
  let opts = open.filter((b) => b !== m.came || open.length === 1);
  if (!opts.length) opts = open;
  m.nk = opts.length ? opts[Math.floor(R() * opts.length)] : -1;
}

export function stepMonsters(monsters, maze, playerCell, light, dt, level, R) {
  const v = 0.5 + 0.1 * level;
  const d = bfs(maze, playerCell);
  for (let i = 0; i < monsters.length; i++) {
    const m = monsters[i];
    if (typeof light[i] !== "number" || light[i] > 0.02) continue;   // lit: it freezes in place
    let left = v * dt;   // cells to walk this step
    for (let guard = 0; left > 1e-9 && guard++ < 64; ) {
      if (m.nk < 0) {
        chooseNext(m, maze, playerCell, d, R);
        if (m.nk < 0 || m.k === playerCell) break;   // no way on, or already at the player
      }
      const kk = m.k, nk = m.nk, f = m.f;
      const take = Math.min(left, 1 - f);
      if (take <= 1e-12) break;
      const c1 = centreOf(maze, kk), c2 = centreOf(maze, nk);
      const f2 = f + take;
      if (f2 < 1) {
        m.f = f2;
        m.x = c1.x + (c2.x - c1.x) * f2;
        m.y = c1.y + (c2.y - c1.y) * f2;
        left -= take;
      } else {
        m.k = nk; m.came = kk; m.nk = -1; m.f = 0;
        m.x = c2.x; m.y = c2.y;
        left -= take;
      }
    }
  }
}

export function checkCaught(game, maze, monsters, pits) {
  const r = 0.35 * maze.cell;
  let reason = null;
  for (const m of monsters) if (!reason && Math.hypot(m.x - game.player.x, m.y - game.player.y) <= r) reason = "monster";
  if (!reason) for (const p of pits) if (Math.hypot(game.player.x - p.x, game.player.y - p.y) < p.r) { reason = "pit"; break; }
  if (!reason) return { caught: false };
  game.lives -= 1;
  game.player.x = maze.start.x;
  game.player.y = maze.start.y;
  return { caught: true, reason };
}
