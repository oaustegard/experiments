// Renders each scene to results/gallery/<id>.png in headless Chromium (SwiftShader WebGPU), from the page itself.
//   python3 -m http.server 8765 --bind 127.0.0.1 --directory reciprocal-hrc-wgsl &
//   NODE_PATH=$(npm root -g) node reciprocal-hrc-wgsl/run/gallery.mjs [N=512] [res=768] [scene ids...]
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const here = dirname(fileURLToPath(import.meta.url));
const out = process.env.OUT || join(here, "..", "results", "gallery");
mkdirSync(out, { recursive: true });
const N = process.argv[2] || 512, res = process.argv[3] || 768;
const ids = process.argv.slice(4);
const port = process.env.PORT || 8765;
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("[page]", m.text().slice(0, 300)); });
const all = ids.length ? ids : ["rose", "stage", "obscura", "lighthouse", "filters", "orrery", "forest", "blinds", "kaleido", "maze", "blank"];
for (const spec of all) {
  const [id, t = "3", exp = ""] = spec.split("@");
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/web/index.html?still=1&scene=${id}&t=${t}&N=${N}&res=${res}${exp ? "&exp=" + exp : ""}`);
  await page.waitForFunction(() => window.__ready, null, { timeout: 600000 });
  if ((await page.evaluate(() => window.__ready)) === "error") { console.log(id, "error", await page.textContent("#error")); continue; }
  const png = await page.evaluate(() => window.__png);
  writeFileSync(join(out, `${id}${spec.includes("@") ? "-" + t + (exp ? "-" + exp : "") : ""}.png`), Buffer.from(png.split(",")[1], "base64"));
  console.log(id, t, `${Date.now() - t0} ms`);
}
await browser.close();
