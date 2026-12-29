// First arrival in a large grid on SwiftShader: node test/big.mjs 128
import { createRequire } from "node:module"; const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http"; import fs from "node:fs";
const srv = http.createServer((q, r) => { if (q.url === "/") { r.writeHead(200, { "content-type": "text/html" }); return r.end("<title>t</title>"); } r.writeHead(200, { "content-type": "text/javascript" }); r.end(fs.readFileSync(new URL("../web/webgpu-kit/wave.js", import.meta.url))); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader"] });
const page = await b.newPage(); page.on("console", (m) => console.log(m.text())); await page.goto(`http://127.0.0.1:${srv.address().port}/`);
console.log(JSON.stringify(await page.evaluate(async (N) => {
  const E = await import("./wave.js"), ad = await navigator.gpu.requestAdapter(), dev = await ad.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: ad.limits.maxStorageBufferBindingSize, maxBufferSize: ad.limits.maxBufferSize } });
  dev.addEventListener("uncapturederror", (e) => console.log("GPU", e.error.message));
  const n = [N, N, N], h = 3.448 / N, L = n.map((v) => v * h), fs = Math.ceil(343 * Math.sqrt(3) / h * 1.0005), lay = E.layout(n), steps = Math.ceil(1.6 * N);
  const e = await E.RoomEngine.create(dev, { dims: lay.dims, code: lay.code, chunk: 64, rooms: [E.room(lay, { L, gam: Array(6).fill(0.03), fs, src: [0.4, 0.5, 0.3], rec: [[1.4, 0.9, 0.7], [L[0] * 0.8, L[1] * 0.1, 1.1]] })] });
  const t = performance.now(), y = await e.run(steps), ms = performance.now() - t, first = [0, 1].map((r) => { let pk = 0, at = -1; for (let s = 0; s < steps; s++) { const v = Math.abs(y[2 * s + r]); if (at < 0 && v > 0.01) at = s; pk = Math.max(pk, v); } return { peak: pk, firstStep: at }; });
  return { N, fs, steps, ms, gcups: N ** 3 * steps / ms / 1e6, expectSteps: [1.15, 2.5].map((d) => d / 343 * fs), first };
}, +process.argv[2] || 128)));
await b.close(); srv.close();
