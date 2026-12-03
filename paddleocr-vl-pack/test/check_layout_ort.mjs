// Run test/layout_ort.html in headless Chromium: node test/check_layout_ort.mjs --ort-dir DIR --ep wasm|webgpu [--model URL --ref URL] [--out f]
// DIR is a local onnxruntime-web@1.31.1 dist/ directory; it is served at /ort/.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const ortDir = path.resolve(arg("ort-dir")), ep = arg("ep", "wasm"), port = +arg("port", "8790");
const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm", ".json": "application/json" };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const f = u.startsWith("/ort/") ? path.join(ortDir, u.slice(5)) : path.join(ROOT, u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream",
                       "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" });
  fs.createReadStream(f).pipe(res);
}).listen(port, "127.0.0.1");
let res;
try {
  const b = await chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
  const page = await b.newPage();
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 2000)));
  await page.goto(`http://127.0.0.1:${port}/test/layout_ort.html?ep=${ep}&ort=/ort/` + (arg("model") ? `&model=${arg("model")}` : "") + (arg("ref") ? `&ref=${arg("ref")}` : ""));
  await page.waitForFunction("window.__result !== null", null, { timeout: 1200000, polling: 1000 });
  res = await page.evaluate("window.__result");
  await b.close();
} finally { srv.close(); }
console.log(JSON.stringify(res));
if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify(res, null, 1));
process.exit(res.error ? 1 : 0);
