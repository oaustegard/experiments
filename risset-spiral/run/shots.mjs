// Pictures of the real WebGPU display. Needs a window: NODE_PATH=$(npm root -g) xvfb-run -a node risset-spiral/run/shots.mjs OUTDIR
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const TYPE = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((q, r) => fs.readFile(path.join(ROOT, new URL(q.url, "http://x").pathname), (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": TYPE[path.extname(new URL(q.url, "http://x").pathname)] ?? "application/octet-stream" }); r.end(d); })); await new Promise((r) => server.listen(0, "127.0.0.1", r));
const b = await chromium.launch({ headless: false, args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan"] }), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
p.on("console", (m) => console.log(m.text())); p.on("pageerror", (e) => console.log("ERR", e));
await p.goto(`http://127.0.0.1:${server.address().port}/risset-spiral/web/index.html`); await p.waitForTimeout(3000);
for (const n of ["Endless rise", "Choir", "Both ways", "Swarm"]) { await p.getByRole("button", { name: n }).click(); await p.waitForTimeout(4000); await p.screenshot({ path: path.join(out, n.replace(" ", "-") + ".png") }); }
await b.close(); server.close();
