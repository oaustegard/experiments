// Replay check of the browser tag trainer (web/train/tag_train.js) against torch (run/tag_ref.py), in headless Chromium on SwiftShader WebGPU.
//
//   python3 -I run/tag_ref.py fixture --res 32 --steps 10 --bs 4 --micro 2 --warmup 2     (once: fixtures/tag32/)
//   cd /home/user/experiments/wgsl-image-diffusion && NODE_PATH=$(npm root -g) node run/tag_check.mjs [--res 32] [--kit PATH] [--lr-emb]
//
// Fresh from the teacher-derived init, same schedule: prints the per-step loss against torch and the EMA parameters' relative L2 against
// torch after the run, and exits 0 only if the mean per-step relative loss difference and the EMA relative L2 are both <= 1e-3.
// Serves this experiment at /exp/ and the vendored web/train/webgpu-kit (a kit file it lacks, train/unet.js, from --kit, default
// /home/user/webgpu-kit), as unet_check.mjs does.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); if (i < 0) return d; const v = argv[i + 1]; argv.splice(i, 2); return v; };
const res = Number(opt("--res", 32));
const embCase = argv.includes("--lr-emb"); if (embCase) argv.splice(argv.indexOf("--lr-emb"), 1);   // the lr_emb 3e-3 case (fixtures/tag<res>_emb); default: lr_emb == lr
const KIT = path.resolve(opt("--kit", "/home/user/webgpu-kit"));
const VENDORED = path.join(HERE, "web/train/webgpu-kit");
const PFX = "/exp/web/train/webgpu-kit/";
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json" };

const server = http.createServer((req, res_) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/") { res_.writeHead(200, { "content-type": "text/html" }); return res_.end("<!doctype html><title>tag check</title>"); }
  let f;
  if (u.startsWith(PFX)) {
    const rel = u.slice(PFX.length);
    f = path.join(VENDORED, rel);                       // train/unet.js comes from the --kit checkout even when a release is vendored (the released one may lack newer kernels)
    if (rel === "train/unet.js" || !fs.existsSync(f)) f = path.join(KIT, rel);
  }
  else if (u.startsWith("/exp/")) f = path.join(HERE, u.slice(5));
  else { res_.writeHead(404); return res_.end(); }
  const ok = [VENDORED, KIT, HERE].some((d) => f.startsWith(d + path.sep));
  if (!ok) { res_.writeHead(403); return res_.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res_.writeHead(404); return res_.end(); }
    res_.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    res_.end(data);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage();
page.on("console", (m) => process.stderr.write(`[page] ${m.text()}\n`));
page.setDefaultTimeout(60 * 60 * 1000);
await page.goto(`http://127.0.0.1:${server.address().port}/`);
let result;
try {
  result = await page.evaluate(async ([res, sfx]) => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { error: "no WebGPU adapter" };
    const L = adapter.limits;
    const device = await adapter.requestDevice({ requiredLimits: {
      maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize,
      maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage, maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize } });
    device.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
    const fetchBytes = async (p) => { const r = await fetch("/exp/" + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); };
    const fetchJson = async (p) => { const r = await fetch("/exp/" + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
    const mod = await import("/exp/web/train/tag_check.js");
    try { return await mod.check(device, { fetchBytes, fetchJson, log: () => {} }, { res, dirSuffix: sfx }); } catch (e) { return { error: String(e.stack || e) }; }
  }, [res, embCase ? "_emb" : ""]);
} finally {
  await browser.close();
  server.close();
}
if (result?.lines) console.log(result.lines.join("\n"));
else console.log(JSON.stringify(result, null, 1));
process.exit(result && result.ok === true ? 0 : 1);
