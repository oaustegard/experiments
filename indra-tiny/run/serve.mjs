// A static server for the experiment directory and a headless Chromium on SwiftShader WebGPU (or the
// GPU of the machine with HEADED=1): page(fn, arg) evaluates fn in a page served from web/.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css" };
export async function open({ extraRoots = {} } = {}) {
  const server = http.createServer((req, res) => {
    let u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>t</title>"); }
    let base = u.startsWith("/page-slices/") ? path.dirname(ROOT) : ROOT;   // the module shared by the OCR pages
    for (const [pre, dir] of Object.entries(extraRoots)) if (u.startsWith(pre)) { base = dir; u = u.slice(pre.length - 1); }
    const f = path.join(base, u);
    if (!f.startsWith(base)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await browser.newPage();
  page.on("console", (m) => process.stderr.write(`${m.text()}\n`));
  page.on("pageerror", (e) => process.stderr.write(`pageerror: ${e.message}\n`));
  const url = `http://127.0.0.1:${server.address().port}`;
  await page.goto(url + "/");
  return { page, url, close: async () => { await browser.close(); server.close(); } };
}
