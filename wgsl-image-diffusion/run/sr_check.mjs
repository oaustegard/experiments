// web/sr/ upsampler on SwiftShader against torch upsample.py on the same checkpoint (max abs <= 1e-4).
//   NODE_PATH=$(npm root -g) node run/sr_check.mjs [CKPT] [NPZ] [WORKDIR]
// Builds the weights (export_upsampler.py) and the fixture (sr_fixture.py) in WORKDIR when missing.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SP = "/tmp/claude-0/s/212859057441/scratchpad/wid";
const [ckpt = `${SP}/up0/uprun/up_ema.pt`, npz = `${SP}/afhq256.npz`, work = `${SP}/sr_check`] = process.argv.slice(2);
fs.mkdirSync(work, { recursive: true });
if (!fs.existsSync(`${work}/weights.bin`)) execFileSync("python3", ["-I", `${HERE}/run/export_upsampler.py`, ckpt, work], { stdio: "inherit" });
if (!fs.existsSync(`${work}/y.f32`)) execFileSync("python3", ["-I", `${HERE}/run/sr_fixture.py`, ckpt, npz, work], { stdio: "inherit" });
const TYPES = { ".js": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let f = u === "/" ? null : u.startsWith("/fx/") ? path.join(work, u.slice(4)) : u.startsWith("/web/") ? path.join(HERE, u) : null;
  if (!f) { if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>sr</title>"); } res.writeHead(404); return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(d); });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage();
page.setDefaultTimeout(20 * 60 * 1000);
await page.goto(`http://127.0.0.1:${server.address().port}/`);
let r;
try {
  r = await page.evaluate(async () => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { error: "no WebGPU adapter" };
    const L = adapter.limits;
    const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: L.maxStorageBufferBindingSize,
      maxBufferSize: L.maxBufferSize, maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage,
      maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize } });
    try {
      const { createUpsampler } = await import("/web/sr/upsampler.js");
      const get = async (n) => new Float32Array(await (await fetch(`/fx/${n}`)).arrayBuffer());
      const w = await get("weights.bin"), x = await get("x.f32"), y = await get("y.f32");
      const tr = await createUpsampler(device, { N: 1, train: false });
      if (w.length !== tr.nParams) return { error: `n_params ${w.length} vs ${tr.nParams}` };
      tr.setParams(w, { ema: false });
      const per = 3 * 64 * 64, perO = 3 * 256 * 256, maxd = [];
      for (let i = 0; i < 2; i++) {
        tr.loadInput(x.subarray(i * per, (i + 1) * per));
        tr.recordForward();
        const o = await tr.read(tr.out.buf, perO);
        let m = 0; for (let k = 0; k < perO; k++) m = Math.max(m, Math.abs(o[k] - y[i * perO + k]));
        maxd.push(m);
      }
      return { maxd, ok: Math.max(...maxd) <= 1e-4 };
    } catch (e) { return { error: String(e.stack || e) }; }
  });
} finally { await browser.close(); server.close(); }
console.log(JSON.stringify(r));
process.exit(r.ok ? 0 : 1);
