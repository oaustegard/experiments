// The page in headless Chromium with a simulated room for a microphone: main speakers above a 110 Hz crossover, a sub below it, wired either way.
//   NODE_PATH=$(npm root -g) node sub-polarity/test/page.mjs [folder for pictures]
import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "../web"), shots = process.argv[2], TYPE = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json" };
const srv = http.createServer((q, r) => { let f = path.join(WEB, new URL(q.url, "http://x").pathname); if (f.endsWith("/")) f += "index.html"; if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "content-type": TYPE[path.extname(f)] }); r.end(fs.readFileSync(f)); });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const b = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] }), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await ctx.newPage(), errors = []; let failed = 0;
p.on("pageerror", (e) => errors.push(e.message)); await ctx.route(/austegard\.com/, (r) => r.abort());
await ctx.addInitScript(() => {
  let c, out, now;
  globalThis.room = async ({ sign = 1, sub = 1, gain = 1, noise = 0.002 }) => {
    const { BASS, CHECK } = await import("/signal.js"); c ??= new AudioContext({ sampleRate: 48000 }); out ??= c.createMediaStreamDestination(); await c.resume(); now?.stop();
    const n = 96000, u = c.createBuffer(1, n, 48000), x = u.getChannelData(0);
    for (const f of [...BASS, ...CHECK]) {                                        // second-order Butterworth halves: high-pass = -w² × low-pass, so alike they cancel at the crossover and with one reversed they add
      const w = f / 110, low = 1 / Math.hypot(1 - w * w, Math.SQRT2 * w), a = gain * 0.02 * (f < 300 ? 1 : 0.25) * low * Math.abs(sign * sub - w * w);
      for (let i = 0; i < n; i++) x[i] += a * Math.sin(2 * Math.PI * f * i / 48000 + f);
    }
    for (let i = 0; i < n; i++) x[i] += noise * (Math.random() - 0.5);
    now = c.createBufferSource(); now.buffer = u; now.loop = true; now.connect(out); now.start();
  };
  navigator.mediaDevices.getUserMedia = async () => { if (globalThis.refuse) throw new DOMException("no", "NotAllowedError"); return out.stream.clone(); };
});
const ok = (name, pass, more = "") => { console.log(`${pass ? "ok  " : "FAIL"} ${name}: ${more}`); if (!pass) failed++; };
const take = async (w, room) => { await p.evaluate((r) => globalThis.room(r), room); await p.click(`#rec${w}`); await p.waitForFunction((k) => !document.getElementById(`rec${k}`).disabled, w, { timeout: 30000 }); return p.textContent(`#say${w}`); };
await p.goto(`http://127.0.0.1:${srv.address().port}/`);
if (shots) await p.screenshot({ path: `${shots}/start.png`, fullPage: true });
await p.evaluate(() => { globalThis.refuse = true; }); ok("refused microphone", /not allowed/.test(await take("A", {}))); await p.evaluate(() => { globalThis.refuse = false; });
ok("silence", /too faint/.test(await take("A", { gain: 0 }))); ok("too loud", /Too loud/.test(await take("A", { gain: 60 })));
const cases = [["B adds up", { sign: 1 }, { sign: -1 }, /Keep the wires/], ["A adds up", { sign: -1 }, { sign: 1 }, /Swap the wires back/], ["A adds up, B recorded 3 dB up", { sign: -1 }, { sign: 1, gain: 1.41 }, /Swap the wires back/],
  ["A adds up, noisy room", { sign: -1, noise: 0.1 }, { sign: 1, noise: 0.1 }, /Swap the wires back/], ["same wiring twice", { sign: 1 }, { sign: 1 }, /No real difference/], ["sub silent", { sub: 0 }, { sub: 0, sign: -1 }, /No real difference/], ["volume doubled", { sign: 1 }, { sign: -1, gain: 2 }, /don't match/]];
for (const [name, A, B, want] of cases) {
  const a = await take("A", A), s = await take("B", B), v = await p.textContent("#verdict"); ok(name, want.test(v) && a === "Recorded." && s === "Recorded.", `${v} | ${await p.textContent("#why")}`);
  if (shots && name === "B adds up") await p.screenshot({ path: `${shots}/result.png`, fullPage: true });
}
await p.reload(); ok("a reload keeps both recordings", await p.isVisible("#result")); await p.click("#again"); ok("start over", !(await p.isVisible("#result")) && await p.isDisabled("#recB")); ok("no page errors", !errors.length, errors.join("; "));
await b.close(); srv.close(); process.exit(failed ? 1 : 0);
