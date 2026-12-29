// Headless checks on SwiftShader (Chromium's software GPU): correctness, not speed.
//   node test/verify.mjs    GPU against reference() in float64 for a batch of two rooms with a sofa-sized solid and
//                           absorbing walls, and the modes of a nearly rigid box against c/2 sqrt(sum (n/L)^2)
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), WEB = path.join(HERE, "..", "web");
const srv = http.createServer((q, r) => { const f = path.join(WEB, "webgpu-kit", path.basename(q.url)); if (q.url === "/") { r.writeHead(200, { "content-type": "text/html" }); return r.end("<title>t</title>"); }
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": "text/javascript" }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader"] });
const page = await b.newPage(); page.on("console", (m) => console.log(m.text())); page.on("pageerror", (e) => console.log("ERR", e.message));
await page.goto(`http://127.0.0.1:${srv.address().port}/`);
const res = await page.evaluate(async () => {
  const E = await import("./wave.js"), ad = await navigator.gpu.requestAdapter(), dev = await ad.requestDevice();
  dev.addEventListener("uncapturederror", (e) => console.log("GPU", e.error.message));
  const lay = E.layout([18, 26, 12], [{ lo: [0.1, 0.05, 0], hi: [0.5, 0.2, 0.35], gam: 0.3 }]), fs = 4000;
  const g = [0.02, 0.05, 0.03, 0.08, 0.02, 0.1], mk = (L) => E.room(lay, { L, gam: g, fs, src: [0.4, L[1] - 0.5, 0.2], rec: [[3.1, 2.2, 1.1], [1.7, 4, 1.2], [L[0], 0, L[2]]] });
  const rooms = [mk([4.14, 6.2, 2.78]), mk([3.7, 5.9, 2.5])], steps = 700, t0 = performance.now();
  const e = await E.RoomEngine.create(dev, { dims: lay.dims, code: lay.code, rooms }), y = await e.run(steps), ms = performance.now() - t0;
  const db = rooms.map((r, k) => { const x = E.reference(lay, r, steps); let err = 0, pk = 0; for (let n = 0; n < steps; n++) for (let q = 0; q < 3; q++) { const v = x[n * 3 + q]; err += (y[n * 6 + k * 3 + q] - v) ** 2; pk = Math.max(pk, Math.abs(v)); } return 20 * Math.log10(Math.sqrt(err / steps / 3) / pk); });
  // modes: float64 reference in a nearly rigid box, mean removed (a closed box keeps the injected volume)
  const L = [2.07, 3.9, 1.39], lb = E.layout([14, 26, 10]), fb = 5000, S = 20000, rm = E.room(lb, { L, gam: Array(6).fill(1e-5), fs: fb, src: [0.2, 0.3, 0.2], rec: [[1.9, 3.7, 1.2]] });
  const eb = await E.RoomEngine.create(dev, { dims: lb.dims, code: lb.code, rooms: [rm] }), x = await eb.run(S); const mean = x.reduce((p, q) => p + q, 0) / S;
  const mag = (f) => { let a = 0, c = 0; for (let n = 0; n < S; n++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / S), p = 2 * Math.PI * f * n / fb; a += w * (x[n] - mean) * Math.cos(p); c += w * (x[n] - mean) * Math.sin(p); } return Math.hypot(a, c); };
  const modes = []; for (let a = 0; a < 4; a++) for (let c = 0; c < 6; c++) for (let d = 0; d < 3; d++) if (a + c + d) {
    const s = (m, q) => Math.sin(Math.PI * m / 2 / lb.n[q]) ** 2 * rm.lam2[q];
    modes.push({ m: [a, c, d], fc: 171.5 * Math.hypot(a / L[0], c / L[1], d / L[2]), fd: Math.asin(Math.sqrt(s(a, 0) + s(c, 1) + s(d, 2))) * fb / Math.PI }); }
  modes.sort((p, q) => p.fd - q.fd);
  // The search grid starts off-centre and the peak is refined with a parabola, so agreement is measured, not built in.
  const first = modes.slice(0, 10).map((m) => { const d = 0.02, fr = Array.from({ length: 27 }, (_, i) => m.fd - 0.253 + i * d), v = fr.map((f) => Math.log(mag(f))), i = v.indexOf(Math.max(...v));
    const interior = i > 0 && i < fr.length - 1, off = interior ? 0.5 * (v[i - 1] - v[i + 1]) / (v[i - 1] - 2 * v[i] + v[i + 1]) : 0, bf = fr[i] + off * d;
    return { ...m, measured: bf, interior, pctVsScheme: 100 * (bf / m.fd - 1), pctVsTheory: 100 * (bf / m.fc - 1) }; });
  return { rmsDbVsFloat64: db, ms, modes: first };
});
res.pass = res.rmsDbVsFloat64.every((v) => v < -75) && res.modes.every((m) => m.interior && Math.abs(m.pctVsScheme) < 0.1);
fs.writeFileSync(path.join(HERE, "../results/verify.json"), JSON.stringify(res, null, 1)); console.log(JSON.stringify({ ...res, modes: res.modes.map((m) => [m.m.join(""), +m.fc.toFixed(2), +m.measured.toFixed(2), +m.pctVsScheme.toFixed(3), +m.pctVsTheory.toFixed(3)].join(" ")) }, null, 1));
await b.close(); srv.close(); process.exit(res.pass ? 0 : 1);
