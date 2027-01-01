// Render the organ in headless Chromium's OfflineAudioContext and write 24-bit... float WAV files to run/sound/out/.
// node run/render_offline.mjs jobs.json   (each job: {name, seconds, rate?, seat?, tap?: "dry", stops: [id...], events: [...]} or {name, piece: id, from?, to?})
import { createRequire } from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const require = createRequire("/opt/node22/lib/node_modules/"); const { chromium } = require("playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), web = path.join(root, "web"), out = path.join(root, "run/sound/out"); fs.mkdirSync(out, { recursive: true });
const TYPES = { ".js": "text/javascript", ".json": "application/json", ".html": "text/html" };
const server = http.createServer((q, s) => {
  const u = new URL(q.url, "http://x"); if (q.method === "POST") { const c = []; q.on("data", (d) => c.push(d)).on("end", () => { fs.writeFileSync(path.join(out, path.basename(u.pathname)), Buffer.concat(c)); s.end("ok"); }); return; }
  if (u.pathname === "/") { s.setHeader("content-type", "text/html"); return s.end("<!doctype html><title>render</title>"); }
  const f = path.join(web, path.normalize(u.pathname)); if (!fs.existsSync(f)) { s.statusCode = 404; return s.end(); }
  s.setHeader("content-type", TYPES[path.extname(f)] || "application/octet-stream"); fs.createReadStream(f).pipe(s);
}).listen(0);
const jobs = JSON.parse(fs.readFileSync(process.argv[2], "utf8")), browser = await chromium.launch(), page = await browser.newPage();
page.on("console", (m) => console.log("[page]", m.text())); page.on("pageerror", (e) => console.log("[error]", e.message));
await page.goto(`http://localhost:${server.address().port}/`);
for (const job of jobs) {
  const r = await page.evaluate(async (job) => {
    const { Organ } = await import("./organ.js"); const rate = job.rate || 48000;
    let ev = job.events || [], secs = job.seconds;
    if (job.piece) {
      const sc = await (await fetch("score.json")).json(), p = sc.pieces.find((x) => x.id === job.piece), a = job.from || 0, b = job.to || p.duration; secs = b - a + 5; ev = [];
      for (const [t, id, on] of p.stops) if (t < b) ev.push([Math.max(0, t - a) + 0.05, "stop", id, on, t]);
      ev.sort((x, y) => x[4] - y[4]);
      for (const [on, off, midi, div] of p.notes) if (off > a && on < b) ev.push([Math.max(0, on - a) + 0.1, "on", div, midi], [off - a + 0.1, "off", div, midi]);
    }
    const ctx = new OfflineAudioContext(2, Math.round(secs * rate), rate), organ = new Organ(ctx); if (job.seat) organ.seat = job.seat;
    const t0 = performance.now(); await organ.init(); const t1 = performance.now();
    (job.tap === "dry" ? organ.node : organ.output).connect(ctx.destination);
    organ.schedule([...(job.stops || []).map((s) => [0, "stop", s, true]), ...ev]);
    await new Promise((r) => setTimeout(r, 60));
    const buf = job.ir ? organ.seats[job.ir].ir : await ctx.startRendering(), t2 = performance.now(), ch = job.irFrom || 0, L = buf.getChannelData(ch), R = buf.getChannelData(ch + 1), n = L.length;
    const w = new ArrayBuffer(44 + n * 8), v = new DataView(w), str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    str(0, "RIFF"); v.setUint32(4, 36 + n * 8, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 32, true); str(36, "data"); v.setUint32(40, n * 8, true);
    const f = new Float32Array(w, 44); let pk = 0, e = 0; for (let i = 0; i < n; i++) { f[2 * i] = L[i]; f[2 * i + 1] = R[i]; pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); e += L[i] ** 2 + R[i] ** 2; }
    await fetch("/" + job.name + ".wav", { method: "POST", body: w });
    return { init_ms: Math.round(t1 - t0), render_ms: Math.round(t2 - t1), realtime: +((t2 - t1) / 1000 / secs).toFixed(4), peak: +pk.toFixed(4), rms_db: +(10 * Math.log10(e / 2 / n + 1e-20)).toFixed(2), drr: Object.entries(organ.seats).map(([k, s]) => k + " " + s.drr.toFixed(1)).join(", ") };
  }, job);
  console.log(job.name, JSON.stringify(r));
}
await browser.close(); server.close();
