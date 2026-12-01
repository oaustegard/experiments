// node olmicro-wgsl/test/check.mjs — serves the repo root, runs test/check.html in headless Chromium on
// SwiftShader WebGPU, prints the per-step parity table against run/ref_from_bin.py's logits and peak PSS.
// Exits 0 when every step's cosine is >= 0.99999 and every greedy token agrees.
import { createRequire } from "module";
const { chromium } = createRequire(import.meta.url)("playwright");   // global install; require() honours NODE_PATH
import { execSync, spawn } from "child_process";
import { fileURLToPath } from "url";
import path from "path";
// Flags (all optional; defaults check the base model): --manifest web/manifest-sft.json --fixture fixture_sft.json --logits logits_sft.f32
const arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : null; };
const qs = new URLSearchParams();
if (arg("manifest")) qs.set("manifest", "../" + arg("manifest").replace(/^(\.\.\/|olmicro-wgsl\/)/, ""));
if (arg("fixture")) qs.set("fixture", arg("fixture"));
if (arg("logits")) qs.set("logits", arg("logits"));
const COS_MIN = 0.99999;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const port = 8794;
const srv = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: root, stdio: "ignore" });
await new Promise((r) => setTimeout(r, 800));
const pss = () => Number(execSync("for p in $(pgrep -f '[c]hrom|[h]eadless_shell'); do awk '/^Pss:/ {print $2}' /proc/$p/smaps_rollup 2>/dev/null; done | awk '{s+=$1} END {print s+0}'").toString()) / 1024;
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
let r;
try {
  const p = await b.newPage();
  p.on("console", (m) => process.stdout.write("  | " + m.text() + "\n"));
  const base = pss(); let peak = 0;
  const iv = setInterval(() => { peak = Math.max(peak, pss()); }, 200);
  await p.goto(`http://127.0.0.1:${port}/olmicro-wgsl/test/check.html${qs.size ? "?" + qs : ""}`);
  await p.waitForFunction(() => window.result, null, { timeout: 1800000 });
  clearInterval(iv);
  r = await p.evaluate(() => window.result);
  if (!r.error) {
    console.log(`\n${"step".padStart(4)} ${"input".padStart(11)} ${"cosine".padStart(10)} ${"1-cos".padStart(8)} ${"max|diff|".padStart(10)} ${"engine".padStart(7)} ${"ref".padStart(7)} agree ${"ms".padStart(8)}`);
    for (const x of r.rows) console.log(`${String(x.step).padStart(4)} ${x.input.padStart(11)} ${x.cos.toFixed(8).padStart(10)} ${(1 - x.cos).toExponential(1).padStart(8)} ${x.maxdiff.toExponential(2).padStart(10)} ${String(x.argmax).padStart(7)} ${String(x.ref_argmax).padStart(7)} ${(x.argmax === x.ref_argmax ? "yes" : "NO").padStart(5)} ${x.ms.toFixed(0).padStart(8)}`);
    console.log(`min cosine ${r.cosMin.toFixed(8)}, max |diff| ${r.maxdiff.toExponential(2)}, greedy ${r.argmaxAgree}/${r.steps}, prefill after reset() cosine ${r.resetCos.toFixed(8)}`);
    console.log(`SwiftShader: load ${(r.loadMs / 1000).toFixed(1)} s, prefill ${(r.prefillMs / 1000).toFixed(2)} s, decode median ${r.decodeMedianMs.toFixed(0)} ms/token (CPU emulation; says nothing about real GPUs)`);
    console.log(`GPU buffers ${(r.gpuBytes / 1e6).toFixed(1)} MB, largest ${(r.maxBuffer / 2 ** 20).toFixed(1)} MiB; PSS base ${base.toFixed(0)} MB, peak ${peak.toFixed(0)} MB, after ${pss().toFixed(0)} MB`);
  } else console.log(r.error);
} finally { await b.close(); srv.kill(); }
const ok = !r.error && !r.gpuErr && r.cosMin >= COS_MIN && r.resetCos >= COS_MIN && r.argmaxAgree === r.steps;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
