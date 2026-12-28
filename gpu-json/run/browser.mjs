// Headless Chromium on SwiftShader (a CPU WebGPU adapter: right answers, meaningless timings), with this directory served.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const req = createRequire(import.meta.url);
let pw; try { pw = req("playwright"); } catch { pw = req(path.join(process.env.NODE_PATH ?? "/opt/node22/lib/node_modules", "playwright")); }
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css" };
export async function open(dirs = {}, opts = {}) {
  const roots = { "/": ROOT, ...dirs };
  const server = http.createServer((q, res) => {
    const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
    const k = Object.keys(roots).filter((k) => u.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    const base = path.resolve(roots[k]), f = path.join(base, u.slice(k.length));
    if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (e, d) => { res.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" }); res.end(d); });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await pw.chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await browser.newPage(opts);
  page.on("console", (m) => console.log(m.text()));
  page.on("pageerror", (e) => console.log("page error:", e.message));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { page, url, close: async () => { await browser.close(); server.close(); } };
}
