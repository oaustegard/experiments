// Runs run/parity.html in headless Chromium (SwiftShader WebGPU) against the torch fixtures and writes
// results/parity.json. Serve the experiment directory first:
//   python3 -m http.server 8765 --bind 127.0.0.1 --directory reciprocal-hrc-wgsl &
//   python3 reciprocal-hrc-wgsl/run/reference.py fixtures && node reciprocal-hrc-wgsl/run/parity.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");   // NODE_PATH=$(npm root -g)
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || 8765;
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage();
page.on("console", (m) => console.log("[page]", m.text()));
page.on("pageerror", (e) => console.log("[pageerror]", e.message));
await page.goto(`http://127.0.0.1:${port}/run/parity.html`);
await page.waitForFunction(() => window.__result, null, { timeout: 600000 });
const res = await page.evaluate(() => window.__result);
console.log(JSON.stringify(res, null, 1));
await browser.close();
if (res.ok) {
  const worst = Math.max(...res.results.map((r) => r.rel));
  writeFileSync(join(here, "..", "results", "parity.json"), JSON.stringify({ ...res, worst_rel: worst, date: new Date().toISOString().slice(0, 10) }, null, 1));
  console.log("worst rel", worst);
  process.exit(worst < 1e-4 ? 0 : 1);
}
process.exit(2);
