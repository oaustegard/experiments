// The recognizer's best-class readback on a real (SwiftShader) WebGPU device in headless Chromium: the BEST kernel
// against the scan decode() does over the read-back probabilities, on rows full of ties, and RecNet.run(x, B, W,
// { best: true }) against RecNet.run(x, B, W) on the tiny model: same class and same probability bits at every
// step, same text. Correctness only; SwiftShader timings mean nothing.
//
//   node web/test/check_best_gpu.mjs        (exit 0 when every check passes)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); } catch { ({ chromium } = require(path.join(process.execPath, "../../lib/node_modules/playwright"))); }
const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".js": "text/javascript", ".json": "application/json", ".html": "text/html", ".txt": "text/plain; charset=utf-8" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/blank") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>blank</title>"); }
  const f = path.join(WEB, u);
  if (!f.startsWith(WEB)) { res.writeHead(404); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const flags = ["--no-sandbox", "--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader"];
const exe = fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined;
const browser = await chromium.launch({ executablePath: exe, args: flags });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("pageerror:", e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/blank`);
const result = await page.evaluate(async () => {
  const K = await import("/rec/kernels.js");
  const { RecNet, requestDevice } = await import("/rec/engine.js");
  const device = await requestDevice();
  const fails = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);

  // 1. BEST on rows of quantised values (many ties, across threads and inside one thread's strided range), through RecNet's own dispatch path
  const rec0 = await RecNet.load(device, "/rec/models/tiny/");
  for (const [m, n] of [[300, 6906], [64, 18710], [40, 100], [8, 255], [8, 256], [8, 257], [5, 1], [3, 7000]]) {
    const x = new Float32Array(m * n);
    for (let i = 0; i < x.length; i++) x[i] = Math.floor(rnd() * 4) / 4;
    if (n > 600) for (let r = 0; r < m; r += 3) { x[r * n + 3] = 1.5; x[r * n + 3 + 256] = 1.5; x[r * n + n - 1] = 1.5; }   // the same maximum at 3, 259 and the last index
    const xb = rec0.get(x.byteLength), yb = rec0.get(m * 8);
    device.queue.writeBuffer(xb, 0, x);
    rec0.uniforms = [];
    const enc = device.createCommandEncoder();
    rec0.pass = enc.beginComputePass();
    rec0.dispatch(K.BEST, [m, n, 0, 0], [xb, yb], [Math.min(m, 65535), Math.ceil(m / 65535), 1]);
    rec0.pass.end(); rec0.pass = null;
    const st = device.createBuffer({ size: m * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    enc.copyBufferToBuffer(yb, 0, st, 0, m * 8);
    device.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    const raw = st.getMappedRange().slice(0), u = new Uint32Array(raw), f = new Float32Array(raw);
    st.destroy();
    let bad = 0;
    for (let r = 0; r < m; r++) {
      let k = 0; for (let v = 1; v < n; v++) if (x[r * n + v] > x[r * n + k]) k = v;
      if (u[2 * r] !== k || !Object.is(f[2 * r + 1], x[r * n + k])) bad++;
    }
    if (bad) fails.push(`BEST m=${m} n=${n}: ${bad} rows differ from the first-maximum scan`);
    rec0.put(xb); rec0.put(yb);
    for (const b of rec0.uniforms) b.destroy();
  }

  // 2. RecNet.run with and without { best: true }
  const rec = await RecNet.load(device, "/rec/models/tiny/");
  const chars = rec.chars;
  rec.chars = chars.map((c, i) => c || (i ? "?" : ""));
  const out = [];
  for (const [B, W] of [[1, 320], [2, 640]]) {
    const x = new Float32Array(B * 3 * 48 * W);
    for (let i = 0; i < x.length; i++) x[i] = rnd() * 2 - 1;
    const a = await rec.run(x, B, W), b = await rec.run(x, B, W, { best: true });
    const T = a.T, V = a.V;
    let bad = 0;
    for (let r = 0; r < B * T; r++) {
      let k = 0; for (let v = 1; v < V; v++) if (a.probs[r * V + v] > a.probs[r * V + k]) k = v;
      if (b.best[r] !== k || !Object.is(b.bestp[r], a.probs[r * V + k])) bad++;
    }
    const ta = rec.decode(a), tb = rec.decode(b);
    if (bad) fails.push(`run B${B} W${W}: ${bad} steps differ`);
    if (JSON.stringify(ta) !== JSON.stringify(tb)) fails.push(`run B${B} W${W}: texts differ`);
    if (b.probs !== undefined || b.best.length !== B * T) fails.push("best result has the wrong shape");
    out.push({ B, W, T, steps: B * T, bad, sameText: JSON.stringify(ta) === JSON.stringify(tb), readbackBytes: { probs: a.probs.byteLength, best: b.best.byteLength + b.bestp.byteLength } });
  }
  return { fails, out };
});
await browser.close();
server.close();
console.log(JSON.stringify(result, null, 1));
if (result.fails.length) { console.log("check_best_gpu: FAIL"); process.exit(1); }
console.log("check_best_gpu: ok");
