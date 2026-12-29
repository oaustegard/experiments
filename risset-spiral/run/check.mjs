// End-to-end check of the page in headless Chromium (SwiftShader WebGPU): the sound, the display, the controls and the WAV.
//   NODE_PATH=$(npm root -g) node risset-spiral/run/check.mjs [outdir]
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module"; import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright"), ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.."), out = process.argv[2] ?? "/tmp/risset"; fs.mkdirSync(out, { recursive: true });
const TYPE = { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".json": "application/json" };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname)); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": TYPE[path.extname(f)] ?? "application/octet-stream" }); r.end(d); }); });
await new Promise((r) => server.listen(0, "127.0.0.1", r)); const base = `http://127.0.0.1:${server.address().port}/risset-spiral/web/`;
const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--autoplay-policy=no-user-gesture-required"] });
const bad = []; const ok = (name, pass, note = "") => { console.log(`${pass ? "ok  " : "FAIL"} ${name} ${note}`); if (!pass) bad.push(name); };

// 1. the synth on its own: levels, continuity and that the ladder repeats
{
  const page = await browser.newPage(); await page.goto(base + "build.json");
  const r = await page.evaluate(async (base) => {
    const { OscBank, reference } = await import(base + "webgpu-kit/oscbank.js"), { Synth } = await import(base + "synth.js"), adapter = await navigator.gpu.requestAdapter(), device = await adapter.requestDevice();
    const sr = 48000, block = 512, blocks = 2, maxPartials = 15360, res = [];
    const cases = { rise: { speed: 1 / 16 }, fast: { speed: -1, voices: 5, detune: 30 }, choir: { speed: 1 / 24, voices: 40, detune: 16, overtones: 6 }, swarm: { speed: -1 / 40, interval: 2, voices: 64, detune: 45, overtones: 2 }, both: { mirror: 1, interval: 7, voices: 4 }, squeeze: { interval: 2, voices: 64, squeeze: 1 }, everything: { interval: 1, voices: 64, overtones: 12, detune: 100, mirror: 1, width: 3 } };
    for (const [name, params] of Object.entries(cases)) {
      const bank = await OscBank.create(device, { block, blocks, maxPartials }), io = bank.input(), s = new Synth({ sampleRate: sr, block, maxPartials, params, cap: 7680 }), n = name === "rise" ? 400 : 60, a = new Float32Array(2048 * n); let cpu = 0, most = 0, fill = 0;
      for (let i = 0; i < n; i++) { if (params.squeeze && i === 20) s.set({ overtones: 12 }); const t = performance.now(); for (let b = 0; b < blocks; b++) io.counts[b] = s.fill(io.u32, io.f32, b); fill += performance.now() - t; most = Math.max(most, ...io.counts); const y = await bank.render(io.u32, io.counts); if (i === 5 && s.count < 1000) { const w = reference(io.u32, io.counts, { block, maxPartials }); cpu = Math.max(...y.map((v, k) => Math.abs(v - w[k]))); } a.set(y, 2048 * i); }
      let e = 0, peak = 0; for (let i = 20480; i < a.length; i++) { e += a[i] ** 2; peak = Math.max(peak, Math.abs(a[i])); }
      // Clicks: the 4th difference of the left channel at the joins between blocks, against the same everywhere else.
      let join = 0, rest = 0; for (let j = 10240; j < a.length / 2 - 8; j++) { const d = Math.abs(a[2 * j] - 4 * a[2 * j + 2] + 6 * a[2 * j + 4] - 4 * a[2 * j + 6] + a[2 * j + 8]); if ((j + 2) % 512 < 4 || (j + 2) % 512 > 508) join = Math.max(join, d); else rest = Math.max(rest, d); }
      res.push({ name, most, rms: Math.sqrt(e / (a.length - 20480)), peak, cpu, join: join / rest, fill: fill / n, voices: s.stacks.target.voices }); bank.destroy();
    }
    return res;
  }, base);
  for (const x of r) { ok(`synth ${x.name}`, x.rms > 0.08 && x.rms < 0.18 && x.cpu < 1e-6 && x.join < 1.3 && x.most < 15360, `partials ${x.most}, voices ${x.voices}, rms ${x.rms.toFixed(3)}, peak ${x.peak.toFixed(2)}, GPU-CPU ${x.cpu.toExponential(1)}, joins ${x.join.toFixed(2)}, packing ${x.fill.toFixed(2)} ms per 21 ms`); }
  await page.close();
}
// 2. the page
for (const [label, search] of [["webgpu sound", "?flat"], ["no webgpu", "?flat&cpu"]]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }), errs = []; page.on("pageerror", (e) => errs.push(String(e))); page.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load/.test(m.text())) errs.push(m.text()); });
  await page.goto(base + "index.html" + search); await page.waitForSelector(".dial canvas"); await page.getByRole("button", { name: "Play", exact: true }).click();
  await page.waitForFunction(() => risset.clock?.played > 24000, null, { timeout: 40000 }).catch(() => {});
  const s1 = await page.evaluate(() => ({ played: risset.clock?.played, u: risset.shown.at[0], stats: document.querySelector(".stats").textContent }));
  ok(`${label}: plays`, s1.played > 24000, JSON.stringify(s1));
  const c = await page.locator(".dial canvas").boundingBox(), pos = () => page.evaluate(() => { const a = risset.shown.at[0]; return a.u + a.base; }), p0 = await pos();
  const at = (deg) => [c.x + c.width / 2 + Math.sin(deg / 57.3) * c.width * 0.3, c.y + c.height / 2 - Math.cos(deg / 57.3) * c.width * 0.3];
  await page.mouse.move(...at(0)); await page.mouse.down(); for (let d = 0; d <= 180; d += 15) { await page.mouse.move(...at(-d)); } await page.waitForTimeout(700); const p1 = await pos(); await page.mouse.up();
  ok(`${label}: dragging half a turn back lowers the pitch half an octave`, Math.abs(p1 - p0 + 0.5) < 0.12, `${(p1 - p0).toFixed(3)}`);
  if (label === "no webgpu") {      // the densest setting has to stay within what a processor can do
    const set = (k, v) => page.locator(`input[name=${k}]`).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); }, v); await set("interval", 1); await set("overtones", 12); await set("voices", 64); await page.waitForTimeout(3000);
    const t = await page.locator(".stats").textContent(); ok(`${label}: the densest setting stays small`, parseInt(t.replace(/,/g, "")) < 150, t);
  }
  await page.getByRole("button", { name: "Choir" }).click(); await page.waitForTimeout(1500); console.log("     ", await page.locator(".stats").textContent());
  if (label === "webgpu sound") {
    await page.screenshot({ path: path.join(out, "choir.png") });
    const dl = page.waitForEvent("download", { timeout: 60000 }); await page.getByRole("button", { name: /Save 30/ }).click(); const f = path.join(out, "page.wav"); await (await dl).saveAs(f);
    const w = fs.readFileSync(f); ok("WAV", w.toString("latin1", 0, 4) === "RIFF" && w.readUInt32LE(40) === w.length - 44 && Math.abs((w.length - 44) / 6 / w.readUInt32LE(24) - 30) < 0.05, `${w.length} bytes, ${w.readUInt32LE(24)} Hz`);
  }
  await page.getByRole("button", { name: "Stop", exact: true }).click(); await page.waitForTimeout(600); const a = await page.evaluate(() => [risset.ctx.state, risset.clock.played]); await page.waitForTimeout(400); const b = await page.evaluate(() => risset.clock.played); ok(`${label}: stops`, a[0] === "suspended" && a[1] === b);
  await page.getByRole("button", { name: "Play", exact: true }).click(); await page.waitForTimeout(1500); ok(`${label}: plays again`, await page.evaluate((p) => risset.clock.played > p + 5000, b));
  ok(`${label}: no errors`, !errs.length && !(await page.locator(".error").count()), errs.join(" | ")); await page.close();
}
await browser.close(); server.close(); console.log(bad.length ? `${bad.length} failed` : "all passed"); process.exit(bad.length ? 1 : 0);
