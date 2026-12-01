// Smoke test of web/index.html in headless Chromium (SwiftShader): convert one image with a local pack.
//   node test/check_page.mjs --pack ../out/packs/r63t4/host/ --img ../out/img/square.png --maxnew 24
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const port = +arg("port", "8766");
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1000));
let res, shot = arg("shot");
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await b.newPage({ viewport: { width: +arg("w", "1400"), height: 1000 } });
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 400)));
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  const url = `http://127.0.0.1:${port}/web/index.html?pack=${arg("pack")}&img=${arg("img")}&maxnew=${arg("maxnew", "24")}`;
  await page.goto(url);
  await page.waitForFunction("window.__done !== undefined", null, { timeout: +arg("timeout", "1800") * 1000, polling: 2000 });
  res = await page.evaluate(() => ({ done: window.__done, status: document.getElementById("status").textContent, stats: document.getElementById("stats").textContent,
    preview: document.getElementById("preview").innerText.slice(0, 600) }));
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  await b.close();
} finally { srv.kill(); }
console.log(JSON.stringify(res, null, 1).slice(0, 4000));
