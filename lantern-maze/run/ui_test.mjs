// Plays the page with real key presses in headless Chromium (SwiftShader WebGPU, drawing offscreen) and checks the
// game rules: walking moves you and walls stop you, Space drops and takes lamps, a pole lets R raise one, pickups
// are collected, reaching the exit wins and Enter starts the next maze.
//   python3 -m http.server 8765 --bind 127.0.0.1 --directory <experiments repo root> &
//   NODE_PATH=$(npm root -g) node lantern-maze/run/ui_test.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const port = process.env.PORT || 8765;
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${port}/lantern-maze/web/index.html?offscreen=1&N=128&level=1&seed=11`);
await page.waitForFunction(() => window.__game?.state?.maze, null, { timeout: 120000 });
let fail = 0;
const ok = (name, cond, info = "") => { console.log(`${cond ? "PASS" : "FAIL"} ${name} ${info}`); if (!cond) fail++; };
const S = (f) => page.evaluate(f);

// walking: hold the key for the open direction out of the start cell; the loop is slow on SwiftShader, so wait on
// the player's position rather than on a fixed time
const dir = await S(() => { const m = __game.state.maze; return (m.walls[0] & 1) ? "ArrowDown" : "ArrowRight"; });
const p0 = await S(() => ({ ...__game.state.player }));
await page.keyboard.down(dir);
await page.waitForFunction(([d, x0, y0]) => { const p = __game.state.player; return Math.hypot(p.x - x0, p.y - y0) > 0.3 * __game.state.maze.cell; }, [dir, p0.x, p0.y], { timeout: 60000 }).catch(() => {});
await page.keyboard.up(dir);
const p1 = await S(() => ({ ...__game.state.player }));
ok("walking moves the player", Math.hypot(p1.x - p0.x, p1.y - p0.y) > 0.01, `moved ${Math.hypot(p1.x - p0.x, p1.y - p0.y).toFixed(3)}`);

// walls: push into the closed side for many update steps; the player must not pass through
const blocked = await S(() => {
  const g = __game, s = g.state, m = s.maze, a = g.cellCentre(0, 0);
  g.set({ player: { ...a } });
  s.keys.add("ArrowLeft"); s.keys.add("ArrowUp"); for (let i = 0; i < 200; i++) g.update(0.05); s.keys.clear();
  const border = s.player.x > 0.004 && s.player.y > 0.004;
  // inside the maze: walk at a closed side of cell (0,0)
  g.set({ player: { ...a } });
  const key = (m.walls[0] & 1) ? "ArrowRight" : (m.walls[0] & 2) ? "ArrowDown" : null;
  if (key) { s.keys.add(key); for (let i = 0; i < 200; i++) g.update(0.05); s.keys.clear(); }
  const c = m.cell, p = s.player;
  return { key, x: +p.x.toFixed(4), y: +p.y.toFixed(4), inCell: p.x < c && p.y < c, border, c };
});
ok("walls stop the player", blocked.inCell && blocked.border && blocked.key, JSON.stringify(blocked));

// lamps: Space drops one, Space again by it takes it back
const lamps0 = await S(() => { const g = __game; g.set({ player: g.cellCentre(0, 0), placed: [] }); return g.state.lamps; });
await page.keyboard.press("Space");
const afterDrop = await S(() => ({ lamps: __game.state.lamps, placed: __game.state.placed.length }));
ok("Space drops a lamp", afterDrop.lamps === lamps0 - 1 && afterDrop.placed === 1, JSON.stringify(afterDrop));
await page.keyboard.press("Space");
const afterTake = await S(() => ({ lamps: __game.state.lamps, placed: __game.state.placed.length }));
ok("Space takes it back", afterTake.lamps === lamps0 && afterTake.placed === 0, JSON.stringify(afterTake));

// R does nothing without a pole
await page.keyboard.press("KeyR");
ok("R needs a pole", await S(() => __game.state.placed.length === 0));

// pickups: stand on the pole, then R raises a lamp
const got = await S(() => {
  const g = __game, s = g.state, pk = s.maze.pickups.find((k) => k.kind === "pole");
  g.set({ player: { x: pk.x, y: pk.y } }); g.update(0.016);
  return { poles: s.poles, got: pk.got };
});
ok("walking onto the pole collects it", got.poles === 1 && got.got, JSON.stringify(got));
await page.keyboard.press("KeyR");
const raised = await S(() => ({ poles: __game.state.poles, placed: __game.state.placed.map((l) => l.raised) }));
ok("R plants a lamp on a pole", raised.poles === 0 && raised.placed.length === 1 && raised.placed[0], JSON.stringify(raised));
await page.keyboard.press("Space");
const back = await S(() => ({ poles: __game.state.poles, lamps: __game.state.lamps, placed: __game.state.placed.length }));
ok("Space takes the raised lamp and its pole back", back.poles === 1 && back.placed === 0 && back.lamps === lamps0, JSON.stringify(back));

// a few frames with a raised lamp: no GPU validation errors
await S(async () => { const g = __game; g.set({ placed: [{ ...g.state.player, raised: true }] }); for (let i = 0; i < 3; i++) await g.frame(); });

// the exit wins; Enter goes to the next, bigger maze
await S(() => { const g = __game, s = g.state; g.set({ player: { x: s.maze.exit.x, y: s.maze.exit.y } }); g.update(0.016); });
ok("reaching the exit wins", await S(() => __game.state.won && !document.getElementById("msg").hidden));
await page.keyboard.press("Enter");
const next = await S(() => ({ level: __game.state.level, n: __game.state.maze.n, won: __game.state.won, lamps: __game.state.lamps }));
ok("Enter starts the next maze", next.level === 2 && next.n > 7 && !next.won && next.lamps === 3, JSON.stringify(next));

// every maze is solvable: the search from the start reaches every cell
const reach = await S(() => {
  const s = __game.state, out = [];
  for (const lv of [1, 3, 6]) for (const seed of [1, 2, 3, 4, 5]) {
    __game.startLevel(lv, seed);
    const m = s.maze; out.push([...m.dist].every((d) => d >= 0) && m.far > 0);
  }
  return out;
});
ok("every cell of 15 mazes is reachable from the start", reach.every(Boolean), `${reach.filter(Boolean).length}/${reach.length}`);
ok("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(fail ? `${fail} failed` : "all passed");
process.exit(fail ? 1 : 0);
