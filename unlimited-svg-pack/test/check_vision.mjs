// Parity of the WebGPU vision encoder (web/vision.js), in headless Chromium on SwiftShader.
//
//   node test/check_vision.mjs                         out/packs/q4 against out/ref/icon512-q4: max |gpu - ref| / max |ref|
//                                                      of the eight vision dumps, each of which must be <= 1e-3
//   node test/check_vision.mjs --pack q4 --ref icon512-q4 [--refdir DIR] [--maxBinding BYTES] [--out FILE.json]
//   node test/check_vision.mjs --ops [text]            kernel parity cases (test/vision_ops.mjs), bar 1e-4
//   node test/check_vision.mjs --plan 2048 [--run]     dispatch count and multiply-adds for a size; --run encodes noise
//
// Exits 1 on any failure. SwiftShader is a CPU rasterizer: its numbers count, its timings do not.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");            // the page imports ../../_lib/wgsl
const EXP = path.basename(path.resolve(HERE, ".."));
const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf("--" + k); if (i < 0) return false; args.splice(i, 1); return true; };
const opt = (k, d) => { const i = args.indexOf("--" + k); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const ops = flag("ops"), run = flag("run");
const plan = opt("plan", ""), pack = opt("pack", "q4"), ref = opt("ref", "icon512-q4"), refdir = opt("refdir", ""), maxBinding = opt("maxBinding", "");
const out = opt("out", ""), timeout = +opt("timeout", "7200"), tol = +opt("tol", "1e-3"), names = opt("names", "");
const NAMES = ["sam_patch", "sam_block1", "sam_block2", "sam_block11", "sam_out", "clip_out", "proj_out", "img_rows"];

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const f = refdir && u.startsWith("/__ref/") ? path.join(path.resolve(refdir), u.slice(7)) : path.join(REPO, u);
  const root = refdir && u.startsWith("/__ref/") ? path.resolve(refdir) : REPO;
  if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(f, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
    const head = { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-store" };
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || "");
    if (m) {   // web/pack.js reads an unsharded weights.bin one array at a time
      const a = +m[1], b = m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
      if (a > b) { res.writeHead(416, { "content-range": `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, { ...head, "content-range": `bytes ${a}-${b}/${st.size}`, "content-length": b - a + 1 });
      return fs.createReadStream(f, { start: a, end: b }).pipe(res);
    }
    res.writeHead(200, { ...head, "content-length": st.size });
    fs.createReadStream(f).pipe(res);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const q = new URLSearchParams();
if (ops) { q.set("ops", "1"); if (args[0]) q.set("only", args[0]); }
else {
  q.set("pack", pack);
  if (plan) { q.set("plan", plan); if (run) q.set("run", "1"); }
  else { q.set("ref", ref); if (refdir) q.set("refbase", "/__ref/"); if (names) q.set("names", names); }
  if (maxBinding) q.set("maxBinding", maxBinding);
}
let res;
const browser = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
try {
  const page = await browser.newPage();
  page.on("console", (m) => process.stderr.write(`  [page] ${m.text().slice(0, 2000)}\n`));
  page.on("pageerror", (e) => process.stderr.write(`  [page error] ${e.message}\n`));
  await page.goto(`http://127.0.0.1:${server.address().port}/${EXP}/test/vision.html?${q}`);
  await page.waitForFunction("window.__result !== null", null, { timeout: timeout * 1000, polling: 1000 });
  res = await page.evaluate("window.__result");
} finally { await browser.close(); server.close(); }

if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
const e = (x) => Number(x).toExponential(2);
let ok = !res.error && !res.gpuError;
if (res.error) console.log("ERROR " + res.error);
if (res.gpuError) console.log("GPU ERROR " + res.gpuError);
if (res.mode === "ops" && res.results) {
  const bad = res.results.filter((r) => !r.pass);
  for (const r of res.results) console.log(`${r.pass ? "ok  " : "FAIL"} ${e(r.err).padStart(9)}  ${r.name}`);
  console.log(`${res.results.length - bad.length}/${res.results.length} kernel cases pass on ${res.device}; worst ${e(Math.max(...res.results.map((r) => r.err)))}`);
  ok = ok && !bad.length && res.results.length > 0;
} else if (res.mode === "plan" && res.dispatches) {
  const total = Object.values(res.macs).reduce((a, b) => a + b, 0);
  console.log(`S = ${res.size}: ${res.tokens} SAM tokens, ${res.rows} image rows, ${res.dispatches} dispatches in ${res.segments} submits, ${res.buffersMB} MB of activation buffers`);
  console.log("dispatches by kernel: " + Object.entries(res.kinds).map(([k, n]) => `${k} ${n}`).join(", "));
  for (const [k, n] of Object.entries(res.macs).sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(24)} ${e(n)} multiply-adds  ${(100 * n / total).toFixed(1)}%`);
  console.log(`  ${"total".padEnd(24)} ${e(total)} multiply-adds (${(2 * total / 1e12).toFixed(2)} TFLOP)`);
  if (res.encodeMs !== undefined) {
    console.log(`encode of noise: ${res.encodeMs} ms on ${res.device}, finite ${res.finite}, max |row| ${e(res.maxAbs)}, same rows after release() ${res.sameAfterRelease}`);
    ok = ok && res.finite && res.sameAfterRelease;
  }
} else if (res.rows) {
  console.log(`pack ${res.pack} (${res.scheme}) against ${res.ref} (${res.refScheme}), S = ${res.size}, ${res.dispatches} dispatches, on ${res.device}`);
  console.log("max |gpu - ref| / max |ref|:");
  for (const n of names ? names.split(",") : NAMES) {
    const r = res.rows[n];
    if (!r) { console.log(`  ${n.padEnd(12)} missing`); ok = false; continue; }
    const pass = r.rel <= tol;
    ok = ok && pass;
    console.log(`  ${n.padEnd(12)} ${e(r.rel)}  ${pass ? "ok  " : "FAIL"} (max |diff| ${e(r.maxdiff)}, max |ref| ${e(r.maxref)}, cosine ${r.cos.toFixed(8)}, ${r.n} values)`);
  }
  console.log(`${ok ? "PASS" : "FAIL"}: bar ${e(tol)}; create ${res.createMs} ms, encode with readbacks ${res.encodeMs} ms (SwiftShader)`);
} else ok = false;
process.exit(ok ? 0 : 1);
