// A static server for the experiment directory and a headless Chromium on SwiftShader's WebGPU, after indra-tiny's.
//   const { page, url, close } = await open({ extraRoots: { "/weights/": dir }, routes: { "/call/": async (rest, req) => Buffer } });
// extraRoots serves folders outside the experiment under a prefix; a route answers with the bytes its handler returns,
// given the path after the prefix (POST bodies are on req.body). Playwright: see nodeModule in nets-ort.mjs.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nodeModule } from "./nets-ort.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json", ".css": "text/css" };

export async function open({ extraRoots = {}, routes = {} } = {}) {
  const server = http.createServer(async (req, res) => {
    const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>t</title>"); }
    for (const [pre, handler] of Object.entries(routes)) if (u.startsWith(pre)) {
      try {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        req.body = Buffer.concat(chunks);
        const out = await handler(u.slice(pre.length), req);
        res.writeHead(200, { "content-type": "application/octet-stream" });
        return res.end(out);
      } catch (e) { res.writeHead(500); return res.end(String(e.stack)); }
    }
    let base = u.startsWith("/page-slices/") ? path.dirname(ROOT) : ROOT, rest = u;   // the module shared by the OCR pages
    for (const [pre, dir] of Object.entries(extraRoots)) if (u.startsWith(pre)) { base = path.resolve(dir); rest = u.slice(pre.length); }
    const f = path.resolve(base, "./" + rest);
    if (!f.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, data) => {
      if (err) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": TYPES[path.extname(f)] ?? "application/octet-stream" });
      res.end(data);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const { chromium } = nodeModule("playwright");
  const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await browser.newPage();
  page.on("console", (m) => process.stderr.write(`${m.text()}\n`));
  page.on("pageerror", (e) => process.stderr.write(`pageerror: ${e.message}\n`));
  page.on("crash", () => process.stderr.write("the browser tab crashed: out of memory, usually\n"));
  const url = `http://127.0.0.1:${server.address().port}`;
  await page.goto(url + "/");
  return { page, url, close: async () => { await browser.close(); server.close(); } };
}
