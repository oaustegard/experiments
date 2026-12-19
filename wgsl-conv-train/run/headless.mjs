// Runs an exported check or job from web/<module>.js in headless Chromium on SwiftShader WebGPU and prints
// its JSON result. Adapted from ettin-wgsl-train/run/headless.mjs.
//
//   node run/headless.mjs <module>:<export> [out.json] [--kit PATH]
//   NODE_PATH=$(npm root -g) node run/headless.mjs smoke:smoke
//
// Serves an inline blank page at /, this directory at /exp/, and the WebGPU kit at /exp/web/webgpu-kit/.
// The kit comes from --kit PATH; without it, web/webgpu-kit/ if vendored, else /home/user/webgpu-kit.
// Calls await mod[export](device, io) with io = { fetchBytes(path) -> ArrayBuffer, fetchJson(path), log }.
// Exits 1 when the call throws or the result has ok: false.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const kitIdx = argv.indexOf("--kit");
let kitArg = null;
if (kitIdx >= 0) { kitArg = argv[kitIdx + 1]; argv.splice(kitIdx, 2); }
const VENDORED = path.join(HERE, "web/webgpu-kit");
const KIT = path.resolve(kitArg ?? (fs.existsSync(VENDORED) ? VENDORED : "/home/user/webgpu-kit"));
const [which, out] = argv;
if (!which || !which.includes(":")) {
  console.error("usage: node run/headless.mjs <module>:<export> [out.json] [--kit PATH]");
  process.exit(2);
}
const [file, fn] = which.split(":");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json" };
const BLANK = "<!doctype html><title>wgsl-conv-train</title>";

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end(BLANK); }
  let f;
  if (u.startsWith("/exp/web/webgpu-kit/")) f = path.join(KIT, u.slice("/exp/web/webgpu-kit/".length));
  else if (u.startsWith("/exp/")) f = path.join(HERE, u.slice("/exp/".length));
  else { res.writeHead(404); return res.end(); }
  const ok = f.startsWith(KIT + path.sep) || f.startsWith(HERE + path.sep);
  if (!ok) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, data) => {
    if (err) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" });
    res.end(data);
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
const page = await browser.newPage();
page.on("console", (m) => process.stderr.write(`[page] ${m.text()}\n`));
page.setDefaultTimeout(30 * 60 * 1000);
await page.goto(`http://127.0.0.1:${port}/`);
let result;
try {
  result = await page.evaluate(async ([file, fn]) => {
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) return { error: "no WebGPU adapter" };
    const L = adapter.limits;
    const device = await adapter.requestDevice({ requiredLimits: {
      maxStorageBufferBindingSize: L.maxStorageBufferBindingSize, maxBufferSize: L.maxBufferSize,
      maxStorageBuffersPerShaderStage: L.maxStorageBuffersPerShaderStage,
      maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize } });
    device.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
    const fetchBytes = async (p) => { const r = await fetch("/exp/" + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.arrayBuffer(); };
    const fetchJson = async (p) => { const r = await fetch("/exp/" + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };
    const mod = await import(`/exp/web/${file}.js`);
    const io = { fetchBytes, fetchJson, log: (m) => console.log(m) };
    const plain = (v) => ArrayBuffer.isView(v) ? Array.from(v) : Array.isArray(v) ? v.map(plain) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)])) : v;
    try { return plain(await mod[fn](device, io)); } catch (e) { return { error: String(e.stack || e) }; }
  }, [file, fn]);
} finally {
  await browser.close();
  server.close();
}
const s = JSON.stringify(result, null, 1);
if (out) fs.writeFileSync(out, s);
console.log(s);
const failed = !result || result.error !== undefined || result.ok === false;
process.exit(failed ? 1 : 0);
