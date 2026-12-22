// Loads a lane's build of Lantern Maze in headless Chromium, in normal and monsters mode, and
// reports script, shader and GPU errors. `node --check` misses all of these: WGSL lives in template
// strings, and it parses a .js file here as a script, not a module.
// Run it from a build's repo root: NODE_PATH=$(npm root -g) node load_check.mjs
// It serves that directory on a free port, so parallel lanes do not collide.
// Run lane-written code only inside claude-workspace's scripts/jail.sh, or on a lane box.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".css": "text/css", ".wgsl": "text/plain" };
const server = createServer(async (req, res) => {
  try {
    const path = join(process.cwd(), normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
    const body = await readFile(path);
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
let broken = 0;
for (const mode of ["normal", "monsters"]) {
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  const msgs = [];
  page.on("pageerror", (e) => msgs.push("script: " + e.message));
  page.on("console", (m) => { if (!/404/.test(m.text()) && (m.type() === "error" || m.type() === "warning")) msgs.push(m.text().replace(/\s+/g, " ")); });
  await page.goto(`http://127.0.0.1:${PORT}/lantern-maze/web/index.html?offscreen=1&N=128&level=1&seed=11${mode === "monsters" ? "&mode=monsters" : ""}`);
  let loaded = true;
  await page.waitForFunction(() => window.__game?.state?.maze, null, { timeout: 30000 }).catch(() => { loaded = false; });
  if (loaded) {
    await page.evaluate(async () => { for (let i = 0; i < 4; i++) { __game.update(0.05); await __game.frame(); await new Promise((r) => setTimeout(r, 200)); } }).catch((e) => msgs.push("frame: " + e.message.split("\n")[0]));
    const banner = await page.evaluate(() => (document.body.innerText.match(/Cannot [^\n]+|is not defined[^\n]*|Uncaught[^\n]+/) || [""])[0]);
    if (banner) msgs.push("banner: " + banner);
  } else msgs.push("never loaded");
  if (msgs.length) broken++;
  console.log(`  ${mode.padEnd(8)} ${msgs.length ? "BROKEN " + msgs[0].slice(0, 170) : "OK"}`);
  await page.close();
}
await browser.close();
server.close();
process.exit(broken ? 1 : 0);
