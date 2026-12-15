// Headless smoke test: serve web/, open the page in Chromium on SwiftShader's WebGPU,
// wait for the engine, click the floor a few times, and save screenshots plus the console.
//
//   node test/smoke.mjs [outDir]            (headless)
//   HEADFUL=1 xvfb-run -a -s "-screen 0 1280x800x24" node test/smoke.mjs [outDir]   (headful, needed for a presenting canvas)
//
// SwiftShader rasterises on the CPU, so the frame rate it logs says nothing about a real GPU;
// this checks that the build starts, renders and takes input.
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { extname, join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");            // repo root, so ../../gpu-bridge/web/relay.js resolves
const out = resolve(process.argv[2] || join(here, "out"));
await mkdir(out, { recursive: true });

const types = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  try {
    const body = await readFile(join(root, path.endsWith("/") ? path + "index.html" : path));
    res.writeHead(200, { "content-type": types[extname(path) || ".html"] || "application/octet-stream", "content-length": body.length });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const url = `http://127.0.0.1:${server.address().port}/glow-garden-three/web/${process.env.Q || ""}`;

const browser = await chromium.launch({
  headless: !process.env.HEADFUL,
  executablePath: "/opt/pw-browsers/chromium",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader",
         "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--no-sandbox"],
});
const page = await browser.newPage({ viewport: { width: Number(process.env.W || 1100), height: Number(process.env.H || 700) }, deviceScaleFactor: 1 });
if (process.env.DUMP_WGSL) await page.addInitScript(() => {
  const o = GPUDevice.prototype.createShaderModule; window.__wgslDump = [];
  GPUDevice.prototype.createShaderModule = function (d) { window.__wgslDump.push(d.code); return o.call(this, d); };
});
const lines = [];
page.on("console", (m) => lines.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => lines.push(`[pageerror] ${e.message}`));
page.on("response", (r) => { if (r.status() >= 400) lines.push(`[http${r.status()}] ${r.url()}`); });

const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => document.getElementById("status").classList.contains("hidden")
  || /failed|needs WebGPU/.test(document.getElementById("msg").textContent), null, { timeout: 180000 });
const started = await page.evaluate(() => document.getElementById("status").classList.contains("hidden"));
console.log(`started=${started} after ${Date.now() - t0} ms`);

let ok = started;
if (started) {
  // Wait for the first frames, then for the scene log line.
  await page.waitForFunction(() => true, null, { timeout: 1000 });
  for (let i = 0; i < 120 && !lines.some((l) => l.includes("glow-garden: scene built")); i++) await page.waitForTimeout(500);
  await page.waitForTimeout(8000);
  await page.screenshot({ path: join(out, "1-start.png") });
  // Click the floor in front of the camera three times, then let the orbs rise.
  for (const [x, y] of [[420, 560], [560, 600], [700, 570]]) {
    await page.mouse.click(x, y);
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, "2-orbs.png") });
  // Drag to orbit.
  await page.mouse.move(550, 350);
  await page.mouse.down();
  await page.mouse.move(350, 300, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(4000);
  await page.screenshot({ path: join(out, "3-orbit.png") });
}
if (started) {
  // A shader the browser rejects shows the status box again.
  const failed = await page.evaluate(() => !document.getElementById("status").classList.contains("hidden")
    && document.getElementById("msg").textContent);
  if (failed) { lines.push(`[pageerror] page shows: ${failed}`); }
  if (process.env.DUMP_WGSL) {
    const mods = await page.evaluate(() => window.__wgslDump || []);
    await writeFile(join(out, "wgsl.json"), JSON.stringify(mods));
    console.log(`dumped ${mods.length} shader modules`);
  }
}
await writeFile(join(out, "console.txt"), lines.join("\n") + "\n");
const errors = lines.filter((l) => /^\[(error|pageerror)\]/.test(l) && !l.includes("Using exceptions for control flow"));
console.log(lines.filter((l) => l.includes("glow-garden") || l.includes("wgpu")).slice(-12).join("\n"));
if (errors.length) { console.log("ERRORS:\n" + errors.slice(0, 20).join("\n")); ok = false; }
await browser.close();
server.close();
process.exit(ok ? 0 : 1);
