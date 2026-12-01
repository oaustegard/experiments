// Run test/engine.html in headless Chromium on SwiftShader and print its parity result.
//   node test/check_engine.mjs --pack full --fx square [--gen 48] [--route coarse] [--out results/x.json]
// SwiftShader timings say nothing about speed on a real GPU.
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const pack = arg("pack", "full"), fx = arg("fx", "square"), gen = arg("gen", "48"), route = arg("route", ""), port = +arg("port", "8765");
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: ROOT, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 1000));
let res;
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await b.newPage();
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 3000)));
  await page.goto(`http://127.0.0.1:${port}/test/engine.html?pack=${pack}&fx=${fx}&gen=${gen}&route=${route}`);
  await page.waitForFunction("window.__result !== null", null, { timeout: +arg("timeout", "1800") * 1000, polling: 2000 });
  res = await page.evaluate("window.__result");
  await b.close();
} finally { srv.kill(); }
console.log(JSON.stringify(res, null, 1));
if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify(res, null, 1));
process.exit(res.error ? 1 : 0);
