// node specter3-late-wgsl/test/check.mjs [--manifest web/manifest-rtn.json] — serves the experiments root, runs
// test/check.html in headless Chromium on SwiftShader WebGPU and prints per-query parity against run/late.py on
// the same decoded weights (test/vectors-<variant>.f32, from run/export.py --check). Exits 0 when every token
// vector's cosine is >= 0.99999 and the kept-token counts and instruction spans agree.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";
const arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : null; };
const qs = arg("manifest") ? "?manifest=../" + arg("manifest").replace(/^(\.\.\/|specter3-late-wgsl\/)/, "") : "";
const COS_MIN = 0.99999;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const port = 8795;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let r;
try {
  const p = await b.newPage();
  p.on("console", (m) => process.stdout.write("  | " + m.text() + "\n"));
  await p.goto(`http://127.0.0.1:${port}/specter3-late-wgsl/test/check.html${qs}`);
  await p.waitForFunction(() => window.result, null, { timeout: 1800000 });
  r = await p.evaluate(() => window.result);
  if (!r.error) {
    console.log(`\nvariant ${r.variant}`);
    console.log(" q  tokens  kept  ref  span      cos min    max|diff|  vs fp32 min  mean      ms");
    for (const x of r.rows) console.log(`${String(x.q).padStart(2)} ${String(x.tokens).padStart(7)} ${String(x.n).padStart(5)} ${String(x.ref_n).padStart(4)}  ${x.span.padEnd(8)} ${x.cosMin.toFixed(8)} ${x.maxdiff.toExponential(2).padStart(9)}  ${x.fullMin.toFixed(5).padStart(11)}  ${x.fullMean.toFixed(5)} ${x.ms.toFixed(0).padStart(7)}`);
    console.log(`min cosine ${r.cosMin.toFixed(8)}, max |diff| ${r.maxdiff.toExponential(2)}, counts and spans ${r.shapesOk ? "agree" : "DIFFER"}`);
    console.log(`SwiftShader load ${(r.loadMs / 1000).toFixed(1)} s (CPU emulation; says nothing about real GPUs); GPU buffers ${(r.gpuBytes / 1e6).toFixed(1)} MB, largest ${(r.maxBuffer / 2 ** 20).toFixed(1)} MiB`);
  } else console.log(r.error);
} finally { await b.close(); srv.kill(); }
const ok = !r.error && !r.gpuErr && r.shapesOk && r.cosMin >= COS_MIN;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
