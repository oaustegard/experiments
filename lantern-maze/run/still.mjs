// Renders game states to results/*.png in headless Chromium (SwiftShader WebGPU), from the page itself.
//   python3 -m http.server 8765 --bind 127.0.0.1 --directory <experiments repo root> &
//   NODE_PATH=$(npm root -g) node lantern-maze/run/still.mjs [N=256] [res=640]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.OUT || join(here, "..", "results");
mkdirSync(out, { recursive: true });
const N = process.argv[2] || 256, res = process.argv[3] || 640, port = process.env.PORT || 8765;
const extra = process.env.Q || "";
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("[page]", m.text().slice(0, 300)); });
await page.goto(`http://127.0.0.1:${port}/lantern-maze/web/index.html?still=1&N=${N}&level=3&seed=7${extra}`);
await page.waitForFunction(() => window.__ready, null, { timeout: 600000 });
if ((await page.evaluate(() => window.__ready)) === "error") { console.log("error", await page.textContent("#error")); process.exit(1); }
const shots = {
  // the torch alone, pointing down the first corridor
  torch: `const g = __game, s = g.state, m = s.maze; const a = g.cellCentre(0, 0);
    const open = !(m.walls[0] & 1); g.set({ player: { ...a, aim: open ? 0 : Math.PI / 2 }, placed: [], resetSeen: true });`,
  // a few cells in, two lamps left behind
  lamps: `const g = __game; const a = g.cellCentre(3, 4), b = g.cellCentre(1, 1), c = g.cellCentre(5, 2);
    g.set({ player: { ...a, aim: 0.6 }, placed: [b, c], resetSeen: true });`,
  // one lamp hoisted on a pole
  raised: `const g = __game; const a = g.cellCentre(5, 5), b = g.cellCentre(5, 5);
    g.set({ player: { x: a.x + 0.02, y: a.y + 0.02, aim: 2.2 }, placed: [{ ...b, raised: true }], flash: false, resetSeen: true });`,
};
// walk the corridors toward the exit, a frame every few steps so the memory of lit floor builds up, leaving lamps
// on the way and one on a pole
shots.journey = `const g = __game, s = g.state, m = s.maze, n = m.n;
  const open = (x, y) => { const k = y * n + x, o = [];
    if (x < n - 1 && !(m.walls[k] & 1)) o.push([x + 1, y]); if (x > 0 && !(m.walls[k - 1] & 1)) o.push([x - 1, y]);
    if (y < n - 1 && !(m.walls[k] & 2)) o.push([x, y + 1]); if (y > 0 && !(m.walls[k - n] & 2)) o.push([x, y - 1]); return o; };
  let e = 0; for (let k = 0; k < n * n; k++) if (m.dist[k] > m.dist[e]) e = k;
  const path = [[e % n, Math.floor(e / n)]];
  while (m.dist[path[0][1] * n + path[0][0]] > 0) { const [x, y] = path[0];
    path.unshift(open(x, y).find(([a, b]) => m.dist[b * n + a] === m.dist[y * n + x] - 1)); }
  const stop = Math.floor(path.length * 0.62), placed = [];
  g.set({ placed: [], resetSeen: true, flash: true });
  for (let i = 0; i < stop; i++) {
    const a = g.cellCentre(...path[i]), b = g.cellCentre(...path[i + 1]);
    const aim = Math.atan2(b.y - a.y, b.x - a.x);
    g.set({ player: { ...a, aim } }); await g.frame();
    if (i === Math.floor(stop * 0.3) || i === Math.floor(stop * 0.7)) placed.push({ ...a, raised: false });
    if (i === Math.floor(stop * 0.85)) placed.push({ ...a, raised: true });
    g.set({ placed });
  }
  const a = g.cellCentre(...path[stop]), b = g.cellCentre(...path[stop + 1]);
  g.set({ player: { ...a, aim: Math.atan2(b.y - a.y, b.x - a.x) } });`;
const only = (process.env.SHOTS || "").split(",").filter(Boolean);
for (const [name, js] of Object.entries(shots)) {
  if (only.length && !only.includes(name)) continue;
  const t0 = Date.now();
  await page.evaluate(`(async () => { ${js} })()`);
  const png = await page.evaluate(async (px) => __game.snap(px), +res);
  writeFileSync(join(out, `${name}.png`), Buffer.from(png.split(",")[1], "base64"));
  console.log(name, `${Date.now() - t0} ms`);
}
await browser.close();
