// Runs bridge/page-job.js in headless Chromium (SwiftShader) with a stand-in for the GPU bridge's ctx, before it goes
// to a real device. The job's r2 input points at this server, which answers from out/packs/*/host/ (the bytes
// run/shard.py uploaded, with Content-Encoding: gzip as R2 sends them) and out/layout_ort/.
//   node test/check_bridge_job.mjs --ort-dir DIR [--pack int8] [--out results/bridge-job-swiftshader.json]
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const port = +arg("port", "8797"), ortDir = path.resolve(arg("ort-dir"));
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".png": "image/png" };
// /r2/<pack dir>/<file> serves out/packs/<pack>/host/<file> as R2 does: gzip shards and vocab with Content-Encoding: gzip.
const R2DIRS = { "int8/": "int8", "q4/": "q4", "full/": "full" };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (u.startsWith("/r2/")) {
    const rel = u.slice(4), dir = Object.keys(R2DIRS).find((d) => rel.startsWith(d));
    let f, enc = false;
    if (dir) {
      const name = rel.slice(dir.length);
      f = path.join(HERE, "out/packs", R2DIRS[dir], "host", name === "vocab.json" ? "vocab.json.gz" : name);
      enc = name !== "manifest.json";
    } else if (rel === "layout/pp-doclayoutv4.onnx") { f = path.join(HERE, "out/layout_ort/layout4_webgpu.onnx.gz"); enc = true; }
    else if (rel === "layout/pp-doclayoutv4-int8.onnx") { f = path.join(HERE, "out/layout_q/int8.onnx.gz"); enc = true; }
    if (!f || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": "application/octet-stream", ...(enc ? { "Content-Encoding": "gzip" } : {}), "Content-Length": fs.statSync(f).size });
    fs.createReadStream(f).pipe(res);
    return;
  }
  const f = u.startsWith("/ort/") ? path.join(ortDir, u.slice(5)) : path.join(HERE, u);
  if (u === "/") { res.writeHead(200, { "Content-Type": "text/html" }); res.end("<!doctype html><title>job</title>"); return; }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
  fs.createReadStream(f).pipe(res);
}).listen(port, "127.0.0.1");
let out;
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await b.newPage();
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 300)));
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  const base = `http://127.0.0.1:${port}/web/`, img = `http://127.0.0.1:${port}/out/img/crop_date.png`;
  const job = fs.readFileSync(path.join(HERE, "bridge/page-job.js"), "utf8");
  out = await page.evaluate(async ({ job, base, img, pack, ort, r2 }) => {
    const logs = [];
    const ctx = {
      inputs: { base, packs: [pack], images: [{ url: img, task: "ocr" }], maxNew: 24, runs: 1, layout: img, layoutEps: ["wasm"], ort, r2 },
      async gpu() { const a = await navigator.gpu.requestAdapter(); return a.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: a.limits.maxStorageBufferBindingSize, maxBufferSize: a.limits.maxBufferSize } }); },
      importModule: (u) => import(u), log: (...a) => { logs.push(a.join(" ")); console.log(...a); }, progress() {}, describe: null,
    };
    const fn = new (Object.getPrototypeOf(async function () {}).constructor)("ctx", job);
    try { return { result: await fn(ctx), logs }; } catch (e) { return { error: String(e.stack || e), logs }; }
  }, { job, base, img, pack: arg("pack", "int8"), ort: `http://127.0.0.1:${port}/ort/`, r2: `http://127.0.0.1:${port}/r2/` });
  await b.close();
} finally { srv.close(); }
const txt = JSON.stringify(out, null, 1);
console.log(txt.slice(0, 3000));
if (arg("out")) fs.writeFileSync(arg("out"), txt);
process.exit(out && out.result && !out.result.errors.length ? 0 : 1);
