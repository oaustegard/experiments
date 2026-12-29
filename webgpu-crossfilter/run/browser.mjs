// Headless Chromium on SwiftShader (a WebGPU adapter that runs on the CPU: right answers, meaningless timings), with
// this directory served and the page's three outside hosts answered from local copies where there are any.
//   DUCKDB_DIST=node_modules/@duckdb/duckdb-wasm/dist   SAMPLES=DIR with taxi-*.parquet
// Playwright cannot answer a request with a body as large as taxi-13m: open that one from /samples/ here instead.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFile } from "node:child_process";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = req(path.join(process.env.NODE_PATH ?? "/opt/node22/lib/node_modules", "playwright")); }
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css", ".wasm": "application/wasm" };
const curl = (url) => new Promise((ok) => execFile("curl", ["-sSfL", "-m", "60", url], { encoding: "buffer", maxBuffer: 1 << 28 }, (e, out) => ok(e ? null : out)));
export async function open({ dirs = {}, gpu = true, viewport, ...opts } = {}) {
  const roots = { "/": ROOT, ...(process.env.SAMPLES ? { "/samples/": process.env.SAMPLES } : {}), "/gpu-bridge/": path.resolve(ROOT, "../gpu-bridge"), ...dirs };
  const server = http.createServer((q, res) => {
    const u = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html");
    if (u === "/blank") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>test page</title>"); }
    const k = Object.keys(roots).filter((k) => u.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    const base = path.resolve(roots[k]), f = path.join(base, u.slice(k.length));
    if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, d) => { res.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }); res.end(d); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const args = ["--no-sandbox"];
  if (gpu) args.push("--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan");
  const browser = await pw.chromium.launch({ args });
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 900 }, ...opts });
  const cache = new Map();
  await context.route((u) => u.hostname !== "127.0.0.1", async (r) => {
    const u = new URL(r.request().url()), name = u.pathname.split("/").pop() || "index.html";
    const local = [process.env.DUCKDB_DIST, process.env.SAMPLES].filter(Boolean).map((d) => path.join(d, name)).find((f) => fs.existsSync(f));
    if (r.request().method() !== "GET") return r.abort();
    if (!cache.has(u.href)) cache.set(u.href, local ? fs.readFileSync(local) : await curl(u.href));
    const body = cache.get(u.href);
    if (!body) return r.abort();
    await r.fulfill({ body, headers: { "content-type": TYPES[path.extname(name)] ?? "application/octet-stream", "access-control-allow-origin": "*", "content-length": String(body.length) } });
  });
  const page = await context.newPage(), errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); if (process.env.VERBOSE || m.text().startsWith("|")) console.log(m.text()); });
  page.on("pageerror", (e) => { errors.push(e.message); console.log("page error:", e.stack || e.message); });
  return { page, errors, url: `http://127.0.0.1:${server.address().port}`, close: async () => { await browser.close(); server.close(); } };
}
