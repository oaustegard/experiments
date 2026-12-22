// monsters_test.mjs: the monster rules (web/monsters.js) without a browser.
//   node lantern-maze/run/monsters_test.mjs
import assert from "node:assert/strict";
import { makeMaze, rng } from "../web/maze.js";
import * as MON from "../web/monsters.js";

const LEVELS = [7, 9, 11, 13, 15, 17];
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

function level(lv, seed) {
  const maze = makeMaze(LEVELS[lv - 1], seed), R = rng(seed ^ 0x9e3779b9);
  const dens = MON.placeDens(maze, lv, R);
  const pits = MON.placePits(maze, R, dens);
  const monsters = MON.makeMonsters(maze, dens);
  return { maze, dens, pits, monsters, R };
}

// 1. dens and pits are never in the start, exit or pickup cells; 6. no monster within 3 cells of the start
for (let lv = 1; lv <= 6; lv++) for (let s = 1; s <= 20; s++) {
  const { maze, dens, pits, monsters } = level(lv, s * 104729);
  const bad = new Set([0, MON.exitCell(maze), ...maze.pickups.map((p) => p.k)]);
  ok(dens.length >= 1 && dens.length <= 1 + lv, `level ${lv} seed ${s}: ${dens.length} dens`);
  for (const k of dens) ok(!bad.has(k), `den in a reserved cell ${k}`);
  for (const p of pits) ok(!bad.has(p.k) && !dens.includes(p.k), `pit in a reserved cell ${p.k}`);
  for (const m of monsters) ok(maze.dist[m.k] > 3, `monster ${maze.dist[m.k]} cells from the start`);
}

// 2. the maze stays solvable: start to exit through the corridors, and in every pit's cell the player can get
// from each open side to every other without its centre entering the pit or its body (game.js: radius
// min(0.012, 0.2 * cell), pushed out of the wall rectangles) touching a wall. Flood fill over a fine grid.
function passable(maze, pit) {
  const G = 48, c = maze.cell, n = maze.n, k = pit.k, x0 = (k % n) * c, y0 = Math.floor(k / n) * c;
  const pr = Math.min(0.012, 0.2 * c);
  const near = maze.rects.filter(([a, b, e, f]) => e > x0 - c && a < x0 + 2 * c && f > y0 - c && b < y0 + 2 * c);
  const free = new Uint8Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const x = x0 + ((i + 0.5) / G) * c, y = y0 + ((j + 0.5) / G) * c;
    if (Math.hypot(x - pit.x, y - pit.y) < pit.r) continue;
    if (near.some(([a, b, e, f]) => Math.hypot(x - Math.min(Math.max(x, a), e), y - Math.min(Math.max(y, b), f)) < pr)) continue;
    free[j * G + i] = 1;
  }
  // each open side's entry: free grid points on that edge row or column
  const sides = MON.neighbors(maze, k).map((b) => {
    const pts = [];
    for (let t = 0; t < G; t++) {
      const [i, j] = b === k + 1 ? [G - 1, t] : b === k - 1 ? [0, t] : b === k + n ? [t, G - 1] : [t, 0];
      if (free[j * G + i]) pts.push(j * G + i);
    }
    return pts;
  });
  if (sides.some((s) => !s.length)) return false;
  const seen = new Uint8Array(G * G), q = [...sides[0]];
  for (const p of q) seen[p] = 1;
  for (let h = 0; h < q.length; h++) {
    const p = q[h], i = p % G, j = Math.floor(p / G);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, w = b * G + a;
      if (a >= 0 && b >= 0 && a < G && b < G && free[w] && !seen[w]) { seen[w] = 1; q.push(w); }
    }
  }
  return sides.every((s) => s.some((p) => seen[p]));
}
for (let lv = 1; lv <= 6; lv++) for (let s = 1; s <= 20; s++) {
  const { maze, pits } = level(lv, s * 7919 + lv);
  ok(MON.bfs(maze, 0)[MON.exitCell(maze)] > 0, "exit reachable");
  for (const p of pits) ok(passable(maze, p), `level ${lv} seed ${s}: pit in cell ${p.k} blocks the way`);
}

// 3. a lit monster does not move, an unlit one does, and one with no reading yet waits
{
  const { maze, monsters, R } = level(3, 99);
  const m0 = { ...monsters[0] };
  MON.stepMonsters(monsters, maze, 0, monsters.map(() => 0.5), 1, 3, R);
  ok(monsters[0].x === m0.x && monsters[0].y === m0.y, "lit monster moved");
  MON.stepMonsters(monsters, maze, 0, [], 1, 3, R);
  ok(monsters[0].x === m0.x && monsters[0].y === m0.y, "unread monster moved");
  MON.stepMonsters(monsters, maze, 0, monsters.map(() => 0), 1, 3, R);
  ok(monsters[0].x !== m0.x || monsters[0].y !== m0.y, "dark monster stood still");
}

// 4. chase reduces corridor distance to the player
for (let s = 1; s <= 10; s++) {
  const { maze, R } = level(4, s * 31);
  const player = MON.exitCell(maze), d = MON.bfs(maze, player);
  const k = [...d.keys()].find((c) => d[c] === 5);
  if (k === undefined) continue;
  const ms = MON.makeMonsters(maze, [k]);
  for (let i = 0; i < 30; i++) MON.stepMonsters(ms, maze, player, [0], 0.1, 4, R);
  ok(d[ms[0].k] < 5, `chase went from 5 to ${d[ms[0].k]}`);
}

// a monster in the player's cell stays there, reaches a player in its corner, and walks on from the centre
{
  const { maze, R } = level(2, 5), c = maze.cell;
  const k = MON.exitCell(maze), mid = { x: ((k % maze.n) + 0.5) * c, y: (Math.floor(k / maze.n) + 0.5) * c };
  const player = { x: mid.x + 0.35 * c, y: mid.y + 0.35 * c }, ms = MON.makeMonsters(maze, [k]);
  for (let i = 0; i < 40; i++) MON.stepMonsters(ms, maze, k, [0], 0.05, 4, R, player);
  ok(Math.hypot(ms[0].x - player.x, ms[0].y - player.y) < 0.05 * c, "reaches the player in the corner");
  let last = { x: ms[0].x, y: ms[0].y }, jump = 0;
  for (let i = 0; i < 40; i++) {
    MON.stepMonsters(ms, maze, 0, [0], 0.05, 4, R, { x: c / 2, y: c / 2 });
    jump = Math.max(jump, Math.hypot(ms[0].x - last.x, ms[0].y - last.y) / c);
    last = { x: ms[0].x, y: ms[0].y };
  }
  ok(jump <= 0.05 * 0.9 + 1e-9, `no jump when the player leaves (${jump.toFixed(3)} cells)`);
}

// 5. contact and pits cost a life and send the player back to the start
{
  const { maze, monsters, pits } = level(2, 5);
  const game = { player: { x: monsters[0].x + 0.2 * maze.cell, y: monsters[0].y }, lives: 3 };
  const a = MON.checkCaught(game, maze, monsters, pits);
  ok(a.caught && a.reason === "monster" && game.lives === 2, "contact");
  ok(game.player.x === maze.start.x && game.player.y === maze.start.y, "reset to start");
  if (pits.length) {
    Object.assign(game.player, { x: pits[0].x, y: pits[0].y });
    const b = MON.checkCaught(game, maze, [], pits);
    ok(b.caught && b.reason === "pit" && game.lives === 1, "pit");
  }
  const far = { player: { ...maze.start }, lives: 1 };
  ok(!MON.checkCaught(far, maze, [], []).caught && far.lives === 1, "nothing near, nothing lost");
}

console.log(`ok ${checks} checks`);
