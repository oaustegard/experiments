// The teacher/student switch in headless Chromium (SwiftShader): open ?net=student&steps=K, wait for the sample,
// switch to the teacher and back, and screenshot each. Weights come from a local directory instead of R2 (whose CORS
// admits only austegard.com): node run/student_check.mjs OUTPREFIX WEIGHTS_DIR [query]
// WEIGHTS_DIR holds model/weights.bin and model-student/weights.bin.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import path from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");   // serve the repo root: relay.js lives in gpu-bridge/
const [out = "/tmp/student", wdir, query = "?net=student&steps=1&seed=5"] = process.argv.slice(2);
const port = 9765 + Math.floor(Math.random() * 1000);
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader",
  "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--use-vulkan=swiftshader"] });
const done = (page) => page.waitForFunction(() => / s · seed|Stopped|Error|lost/.test(document.getElementById("status").textContent),
  null, { timeout: 900000 });
try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  page.on("console", (m) => { if (m.type() === "error") console.log("[console]", m.text().slice(0, 300)); });
  await page.route(/r2\.dev\/models\/wgsl-image-diffusion\/(.+)$/, (route) => {
    const rel = route.request().url().match(/wgsl-image-diffusion\/(.+)$/)[1];
    route.fulfill({ status: 200, body: readFileSync(path.join(wdir, rel)), headers: { "access-control-allow-origin": "*" } });
  });
  await page.goto(`http://127.0.0.1:${port}/wgsl-image-diffusion/web/index.html${query}`);
  await done(page);
  console.log("student:", await page.textContent("#status"), "| url", page.url().split("?")[1]);
  await page.screenshot({ path: `${out}-1-student.png` });
  await page.click('#ksteps button[data-v="4"]');
  await done(page);
  console.log("student 4:", await page.textContent("#status"), "| url", page.url().split("?")[1]);
  await page.click('#net button[data-v="teacher"]');
  await page.waitForTimeout(300);
  await done(page);
  console.log("teacher (40 steps):", await page.textContent("#status"));
  console.log("teacher:", await page.textContent("#status"), "| url", page.url().split("?")[1],
    "| kRow hidden", await page.locator("#kRow").isHidden(), "| cfgRow hidden", await page.locator("#cfgRow").isHidden());
  await page.screenshot({ path: `${out}-2-teacher.png` });
} finally { await browser.close(); srv.kill(); }
