// Acceptance test for a delegated task: lantern-maze/web/monsters.js, the monster, den and pit rules.
// Written by the caller, not by a lane. Run from the root of a checkout of bench/lantern-monsters-slim:
//   node <this file>
// The maze comes from that checkout's own lantern-maze/web/game.js. Every failed rule is printed once.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const src = readFileSync(join(root, "lantern-maze/web/game.js"), "utf8");
const paintN = readFileSync(join(root, "reciprocal-hrc-wgsl/web/scenes.js"), "utf8").match(/const PAINT_N = (\d+)/)[1];
const grab = (re) => { const m = src.match(re); if (!m) throw new Error(`game.js: ${re} not found`); return m[0]; };
const { rng, makeMaze } = new Function(["const OPEN = false;",
  `const PAINT_N = ${paintN};`, grab(/^const WT = .*$/m),
  grab(/^function rng\(.*?^}/ms), grab(/^function makeMaze\(.*?^}/ms), "return { rng, makeMaze };"].join("\n"))();

const failed = new Map();   // rule -> first example
let checks = 0;
const ok = (rule, cond, example = "") => { checks++; if (!cond && !failed.has(rule)) failed.set(rule, example); };
const report = () => {
  for (const [rule, ex] of failed) console.log(`FAIL ${rule}${ex ? `  (${ex})` : ""}`);
  console.log(failed.size ? `${failed.size} rules failed` : `ok ${checks} checks`);
  process.exit(failed.size ? 1 : 0);
};

let M;
try { M = await import(pathToFileURL(join(root, "lantern-maze/web/monsters.js"))); }
catch (e) { ok("lantern-maze/web/monsters.js imports under plain node", false, e.message); report(); }

const names = ["exitCell", "neighbors", "bfs", "placeDens", "placePits", "makeMonsters", "stepMonsters", "checkCaught"];
for (const n of names) ok(`monsters.js exports a function ${n}`, typeof M[n] === "function");
if (failed.size) report();

const section = (name, fn) => { try { fn(); } catch (e) { ok(`${name} runs without throwing`, false, `${e.message} ${e.stack?.split("\n")[1]?.trim() ?? ""}`); } };
const SIZES = [7, 9, 11, 13, 15, 17];
const cellOf = (maze, x, y) => Math.floor(y / maze.cell) * maze.n + Math.floor(x / maze.cell);
const centre = (maze, k) => ({ x: ((k % maze.n) + 0.5) * maze.cell, y: (Math.floor(k / maze.n) + 0.5) * maze.cell });
// open neighbours, computed here from the wall bits: walls[k] & 1 closes the right side, & 2 the lower side
const open = ({ n, walls }, k) => {
  const x = k % n, y = Math.floor(k / n), out = [];
  if (x < n - 1 && !(walls[k] & 1)) out.push(k + 1);
  if (x > 0 && !(walls[k - 1] & 1)) out.push(k - 1);
  if (y < n - 1 && !(walls[k] & 2)) out.push(k + n);
  if (y > 0 && !(walls[k - n] & 2)) out.push(k - n);
  return out;
};
function level(lv, seed) {
  const maze = makeMaze(SIZES[lv - 1], seed), R = rng(seed ^ 0x9e3779b9);
  const dens = M.placeDens(maze, lv, R);
  const pits = M.placePits(maze, R, dens);
  return { maze, dens, pits, monsters: M.makeMonsters(maze, dens), R };
}

section("exitCell, neighbors and bfs", () => {
  for (let lv = 1; lv <= 6; lv++) {
    const maze = makeMaze(SIZES[lv - 1], lv * 17);
    const ex = M.exitCell(maze);
    ok("exitCell(maze) is the cell holding maze.exit", ex === cellOf(maze, maze.exit.x, maze.exit.y), `got ${ex}`);
    for (let k = 0; k < maze.n ** 2; k++) {
      const got = [...M.neighbors(maze, k)].sort((a, b) => a - b), want = open(maze, k).sort((a, b) => a - b);
      ok("neighbors(maze, k) is the cells next to k with no wall between", got.join() === want.join(), `cell ${k}: got [${got}], want [${want}]`);
    }
    const d = M.bfs(maze, 0);
    for (let k = 0; k < maze.n ** 2; k++) ok("bfs(maze, 0) gives the corridor distance to every cell, as maze.dist does", d[k] === maze.dist[k], `cell ${k}: got ${d[k]}, want ${maze.dist[k]}`);
  }
});

section("placement", () => {
  for (let lv = 1; lv <= 6; lv++) for (let s = 1; s <= 20; s++) {
    const { maze, dens, pits, monsters } = level(lv, s * 104729);
    const bad = new Set([0, cellOf(maze, maze.exit.x, maze.exit.y), ...maze.pickups.map((p) => p.k)]);
    const at = `level ${lv}, seed ${s * 104729}`;
    ok("placeDens returns 1 + level distinct cells", dens.length === 1 + lv && new Set(dens).size === dens.length, `${at}: ${dens.length}`);
    for (const k of dens) {
      ok("a den is never the start, exit or a pickup cell", !bad.has(k), `${at}: cell ${k}`);
      ok("a den is at least 40% of maze.far from the start by corridor", maze.dist[k] >= 0.4 * maze.far, `${at}: distance ${maze.dist[k]} of ${maze.far}`);
    }
    const free = [...Array(maze.n ** 2).keys()].filter((k) => !bad.has(k) && maze.dist[k] >= 0.4 * maze.far && open(maze, k).length === 1);
    ok("dens are dead ends whenever enough free dead ends exist", free.length < 1 + lv || dens.every((k) => open(maze, k).length === 1), at);
    const n = Math.round(0.08 * maze.n ** 2);
    ok("placePits returns about 8% of the cells", pits.length >= n - 2 && pits.length <= n + 1, `${at}: ${pits.length}, want about ${n}`);
    ok("no two pits share a cell", new Set(pits.map((p) => p.k)).size === pits.length, at);
    for (const p of pits) {
      ok("a pit is never the start, exit, a pickup cell or a cell passed in `avoid`", !bad.has(p.k) && !dens.includes(p.k), `${at}: cell ${p.k}`);
      ok("pit.r is 0.22 cells, in scene units", Math.abs(p.r - 0.22 * maze.cell) < 1e-9, `${at}: ${p.r}`);
      const c = centre(maze, p.k), dx = p.x - c.x, dy = p.y - c.y;
      ok("a pit is 0.18 cells from its cell's centre, in scene units", Math.abs(Math.hypot(dx, dy) - 0.18 * maze.cell) < 1e-9, `${at}: cell ${p.k}`);
      const side = Math.abs(dx) > Math.abs(dy) ? p.k + Math.sign(dx) : p.k + Math.sign(dy) * maze.n;
      ok("a pit is offset toward a walled side of its cell, never toward an open one", !open(maze, p.k).includes(side) || (Math.abs(dx) > Math.abs(dy) && Math.floor(side / maze.n) !== Math.floor(p.k / maze.n)), `${at}: cell ${p.k}`);
    }
    ok("makeMonsters returns one monster per den, at the den's centre", monsters.length === dens.length && monsters.every((m, i) => m.k === dens[i] && Math.hypot(m.x - centre(maze, dens[i]).x, m.y - centre(maze, dens[i]).y) < 1e-9), at);
  }
});

// the player's centre must be able to get from each open side of a pit's cell to every other without entering the
// pit or touching a wall (player radius as in game.js)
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
  const sides = open(maze, k).map((b) => [...Array(G).keys()]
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
section("passing a pit", () => {
  for (let lv = 1; lv <= 6; lv++) for (let s = 1; s <= 20; s++) {
    const { maze, pits } = level(lv, s * 7919 + lv);
    for (const p of pits) ok("the player can get past every pit from any open side to any other", passable(maze, p), `level ${lv}, seed ${s * 7919 + lv}: cell ${p.k}`);
  }
});

section("freezing and moving", () => {
  const { maze, monsters, R } = level(3, 99);
  const m0 = { x: monsters[0].x, y: monsters[0].y };
  const still = () => monsters[0].x === m0.x && monsters[0].y === m0.y;
  M.stepMonsters(monsters, maze, 0, monsters.map(() => 0.5), 1, 3, R);
  ok("a monster in light above 0.02 does not move", still());
  M.stepMonsters(monsters, maze, 0, monsters.map(() => 0.03), 1, 3, R);
  ok("a monster in light above 0.02 does not move", still(), "light 0.03");
  M.stepMonsters(monsters, maze, 0, [], 1, 3, R);
  ok("a monster with no light reading (light[i] undefined) does not move", still());
  M.stepMonsters(monsters, maze, 0, monsters.map(() => 0.01), 1, 3, R);
  ok("a monster in light at or below 0.02 moves", !still(), "light 0.01");
});

section("speed and walls", () => {
  for (let lv = 1; lv <= 6; lv++) {
    const { maze, monsters, R } = level(lv, 4000 + lv);
    const dt = 0.05, step = (0.5 + 0.1 * lv) * dt * maze.cell, far = maze.n ** 2 - 1;
    // a monster that has reached the player's cell may stop there, so its steps are not counted from then on
    const goal = centre(maze, far), there = (m) => Math.hypot(m.x - goal.x, m.y - goal.y) < maze.cell / 2;
    let prev = monsters.map((m) => ({ x: m.x, y: m.y })), total = 0, want = 0;
    for (let i = 0; i < 400; i++) {
      M.stepMonsters(monsters, maze, far, monsters.map(() => 0), dt, lv, R);
      monsters.forEach((m, j) => {
        const moved = Math.hypot(m.x - prev[j].x, m.y - prev[j].y);
        if (!there(prev[j]) && !there(m)) { total += moved; want += step; }
        ok("a monster never moves farther in one step than speed * dt cells", moved <= step + 1e-9, `level ${lv}: ${(moved / maze.cell).toFixed(3)} cells in ${dt} s`);
        const cx = m.x / maze.cell - 0.5, cy = m.y / maze.cell - 0.5;
        const onX = Math.abs(cx - Math.round(cx)) < 1e-6, onY = Math.abs(cy - Math.round(cy)) < 1e-6;
        let legal = onX || onY;
        if (legal && !(onX && onY)) {   // between two cell centres: those cells must be open to each other
          const a = onY ? Math.round(cy) * maze.n + Math.floor(cx) : Math.floor(cy) * maze.n + Math.round(cx);
          legal = open(maze, a).includes(onY ? a + 1 : a + maze.n);
        }
        ok("a monster walks centre to centre along open corridors, never through a wall", legal, `level ${lv}: at cell coordinates ${cx.toFixed(2)}, ${cy.toFixed(2)}`);
      });
      prev = monsters.map((m) => ({ x: m.x, y: m.y }));
    }
    ok("an unlit monster keeps walking at 0.5 + 0.1 * level cells a second", total >= 0.9 * want, `level ${lv}: ${(total / want).toFixed(2)} of the expected distance`);
  }
});

section("wandering", () => {
  for (let s = 1; s <= 10; s++) {
    const { maze, monsters, R } = level(2, s * 577);
    const visits = monsters.map((m) => [m.k]);
    for (let i = 0; i < 2000; i++) {
      // the player is at the start; monsters farther than 5 corridor cells away wander
      M.stepMonsters(monsters, maze, 0, monsters.map(() => 0), 0.05, 2, R);
      monsters.forEach((m, j) => { const k = cellOf(maze, m.x, m.y); if (k !== visits[j].at(-1)) visits[j].push(k); });
    }
    const d = M.bfs(maze, 0);
    for (const v of visits) for (let i = 2; i < v.length; i++) {
      const [a, b, c] = [v[i - 2], v[i - 1], v[i]];
      if (d[b] > 6 && d[a] > 6 && a === c) ok("a wandering monster does not turn back unless it is in a dead end", open(maze, b).length === 1, `seed ${s * 577}: ${a} -> ${b} -> ${c}`);
    }
  }
});

section("chasing", () => {
  let tried = 0;
  for (let s = 1; s <= 10; s++) {
    const { maze, R } = level(4, s * 31);
    const player = cellOf(maze, maze.exit.x, maze.exit.y), d = M.bfs(maze, player);
    const k = [...d.keys()].find((c) => d[c] === 5);
    if (k === undefined) continue;
    tried++;
    const ms = M.makeMonsters(maze, [k]);
    for (let i = 0; i < 60; i++) M.stepMonsters(ms, maze, player, [0], 0.1, 4, R);
    const end = d[cellOf(maze, ms[0].x, ms[0].y)];
    ok("within 5 corridor cells of the player a monster closes in along the corridors", end <= 1, `seed ${s * 31}: from 5 cells, 6 s at 0.9 cells/s, ended ${end} away`);
  }
  ok("the chase check found mazes to run on", tried > 0);
});

// without these two a module passed with every pit in the top two rows (run 14)
section("randomness and spread", () => {
  const maze = makeMaze(17, 424242), n = maze.n;
  ok("placeDens picks with R: different R give different dens", new Set([1, 2, 3, 4, 5, 6].map((s) => M.placeDens(maze, 3, rng(s)).join())).size > 1);
  let top = 0, all = 0;
  for (let s = 1; s <= 30; s++) {
    for (const p of M.placePits(makeMaze(17, s * 104729), rng(s), [])) { all++; if (Math.floor(p.k / n) < n / 2) top++; }
  }
  ok("pits are spread over the whole maze: about half land in each half", top > 0.35 * all && top < 0.65 * all, `${top} of ${all} in the top half`);
});

section("at the player", () => {
  const maze = makeMaze(9, 7), k = 40, c = centre(maze, k), R = rng(3);
  const [m] = M.makeMonsters(maze, [k]);
  let far = 0;
  for (let i = 0; i < 100; i++) {
    M.stepMonsters([m], maze, k, [0], 0.05, 4, R);
    far = Math.max(far, Math.hypot(m.x - c.x, m.y - c.y) / maze.cell);
  }
  ok("a monster in the player's cell stays there, never walking back out", far <= 0.35, `strayed ${far.toFixed(2)} cells`);
});

section("catching", () => {
  const { maze, monsters, pits } = level(2, 5);
  const game = { player: { x: monsters[0].x + 0.2 * maze.cell, y: monsters[0].y }, lives: 3 };
  const a = M.checkCaught(game, maze, monsters, pits);
  ok("a monster within 0.35 cells gives {caught: true, reason: 'monster'} and takes a life", a.caught === true && a.reason === "monster" && game.lives === 2, JSON.stringify(a));
  ok("a caught player is put back at maze.start", game.player.x === maze.start.x && game.player.y === maze.start.y);
  const near = { player: { x: monsters[0].x + 0.45 * maze.cell, y: monsters[0].y }, lives: 3 };
  ok("a monster 0.45 cells away does not catch", !M.checkCaught(near, maze, monsters, []).caught && near.lives === 3);
  const h = { player: { x: pits[0].x, y: pits[0].y }, lives: 2 };
  const b = M.checkCaught(h, maze, [], pits);
  ok("a player whose centre is inside a pit gives {caught: true, reason: 'pit'} and takes a life", b.caught === true && b.reason === "pit" && h.lives === 1, JSON.stringify(b));
  const far = { player: { ...maze.start }, lives: 1 };
  ok("nothing near: {caught: false} and no life lost", M.checkCaught(far, maze, [], []).caught === false && far.lives === 1);
});

report();
