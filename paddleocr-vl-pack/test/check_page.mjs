// Smoke test of web/index.html in headless Chromium (SwiftShader). Serves the experiments checkout (so
// ../../ppocr-pack/web/ resolves) plus a local onnxruntime-web dist at /ort/.
//   node test/check_page.mjs --ort-dir DIR --img ../out/img/crop_date.png --mode ocr --task ocr --pack int8 [--maxnew 24]
//   node test/check_page.mjs --ort-dir DIR --img ../out/img/demo.png --mode layout --reader tiny [--shot f.png] [--out f.json]
// Packs come from ../out/packs/ and the layout model from ../out/layout_q/int8.onnx, the file the page loads from R2
// (local files, not R2; --layout for another).
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const port = +arg("port", "8795"), ortDir = arg("ort-dir") && path.resolve(arg("ort-dir"));
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg" };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const f = u.startsWith("/ort/") && ortDir ? path.join(ortDir, u.slice(5)) : path.join(ROOT, u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Content-Length": fs.statSync(f).size });
  fs.createReadStream(f).pipe(res);
}).listen(port, "127.0.0.1");
let res;
const shot = arg("shot");
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await b.newPage({ viewport: { width: +arg("w", "1400"), height: 1000 } });
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 400)));
  page.on("pageerror", (e) => console.log("  [pageerror]", e.message));
  const q = new URLSearchParams({ packs: "../out/packs/", pack: arg("pack", "int8"), img: arg("img"), maxnew: arg("maxnew", "24"),
    mode: arg("mode", "ocr"), task: arg("task", "ocr"), reader: arg("reader", "vl"), layout: arg("layout", "../out/layout_q/int8.onnx"),
    layoutEp: arg("layout-ep", "wasm"), ort: "/ort/" });
  await page.goto(`http://127.0.0.1:${port}/paddleocr-vl-pack/web/index.html?${q}`);
  await page.waitForFunction("window.__done !== undefined", null, { timeout: +arg("timeout", "3000") * 1000, polling: 2000 });
  res = await page.evaluate(() => ({ done: window.__done, status: document.getElementById("status").textContent, stats: document.getElementById("stats").textContent,
    preview: document.getElementById("preview").innerText.slice(0, 1500) }));
  if (shot) await page.screenshot({ path: shot, fullPage: true });
  await b.close();
} finally { srv.close(); }
console.log(JSON.stringify(res, null, 1).slice(0, 5000));
if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify(res, null, 1));
