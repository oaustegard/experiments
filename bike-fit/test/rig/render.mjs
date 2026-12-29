// Renders the test clips: node render.mjs [name ...]. Writes clips/<name>.mp4 and clips/<name>.json (the true joints of each frame).
import { createRequire } from "node:module"; import { spawn } from "node:child_process"; import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../.."), out = path.join(here, "../clips"); fs.mkdirSync(out, { recursive: true });
export const CLIPS = {
  good: {}, low: { saddle: -.07 }, high: { saddle: -.005 }, yaw15: { yaw: 15 }, yawm15: { yaw: -15 }, tuck: { tuck: .8, saddle: -.035 }, woman: { woman: 1, look: { top: 0x2f7d5b, hair: 0x5a3a20 } },
  left: { yaw: 180 - 0, mirror: true }, dark: { look: { top: 0x15161a, legs: 0x101114, skin: 0x5a3a28, sock: 0x15161a } }, portrait: { w: 540, h: 960, dist: 5.2 }, front: { front: true, dist: 3.2 },
};
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };
const srv = http.createServer((q, r) => { const p = path.join(root, decodeURIComponent(q.url.split("?")[0])), f = p.endsWith("/") ? p + "index.html" : p; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); r.end(b); }); }).listen(0);
const names = process.argv.slice(2), FPS = 30, SECONDS = 6, b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const n of names.length ? names : Object.keys(CLIPS)) {
  const { mirror, ...q } = CLIPS[n]; if (mirror) q.yaw = 0;
  const p = await b.newPage(); p.on("pageerror", (e) => { console.error(n, String(e).slice(0, 400)); }); p.on("console", (m) => m.type() === "error" && console.error(n, m.text().slice(0, 300)));
  await p.goto(`http://localhost:${srv.address().port}/bike-fit/test/rig/`); await p.waitForFunction("window.ready"); await p.evaluate((o) => window.rig(o), q);
  const w = q.w || 960, h = q.h || 540, ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-r", FPS, "-i", "-", "-vf", mirror ? "hflip" : "null", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-g", "15", `${out}/${n}.mp4`], { stdio: ["pipe", "inherit", "inherit"] }), truth = [];
  for (let i = 0; i < FPS * SECONDS; i++) { const [g, u] = await p.evaluate(async (t) => { const g = window.shot(t); return [g, document.querySelector("#c").toDataURL("image/jpeg", .92)]; }, i / FPS); if (mirror) for (const k in g.px) g.px[k][0] = w - g.px[k][0]; truth.push(g); ff.stdin.write(Buffer.from(u.split(",")[1], "base64")); }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r)); fs.writeFileSync(`${out}/${n}.json`, JSON.stringify({ w, h, fps: FPS, rpm: q.rpm || 88, crank: 170, frames: truth })); console.log(n, truth.length); await p.close();
}
await b.close(); srv.close();
