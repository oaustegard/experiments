// node specter3-late-wgsl/test/index_check.mjs — runs test/index_check.html in headless Chromium on SwiftShader
// WebGPU. PASS when every document score is within 1e-3 of RemexIndex.search's and every top-10 is the same.
// Needs out/msd-index.bin and test/index_cases.json from run/demo_export.py index.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const port = 8796;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let r;
try {
  const p = await b.newPage();
  p.on("console", (m) => process.stdout.write("  | " + m.text() + "\n"));
  await p.goto(`http://127.0.0.1:${port}/specter3-late-wgsl/test/index_check.html`);
  await p.waitForFunction(() => window.result, null, { timeout: 600000 });
  r = await p.evaluate(() => window.result);
} finally { await b.close(); srv.kill(); }
const ok = !r.error && !r.gpuErr && r.maxdiff < 1e-3 && r.top10;
console.log(r.error ?? `max |diff| ${r.maxdiff.toExponential(2)}, top-10 ${r.top10 ? "identical" : "DIFFERS"}`);
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
