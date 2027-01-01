// The live path in a real AudioContext: suspended start, resume, keys, stops, seat change, silence
import { createRequire } from "node:module"; import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const { chromium } = createRequire("/opt/node22/lib/node_modules/")("playwright"), web = new URL("../../web/", import.meta.url).pathname;
const server = http.createServer((q, s) => { const u = new URL(q.url, "http://x"); if (u.pathname === "/") { s.setHeader("content-type", "text/html"); return s.end("<button>go</button>"); } const f = path.join(web, u.pathname); if (!fs.existsSync(f)) { s.statusCode = 404; return s.end(); } s.setHeader("content-type", f.endsWith("json") ? "application/json" : "text/javascript"); s.end(fs.readFileSync(f)); }).listen(0);
const b = await chromium.launch(), page = await b.newPage(); page.on("pageerror", (e) => console.log("ERR", e.message)); page.on("console", (m) => console.log(m.text()));
await page.goto(`http://localhost:${server.address().port}/`);
const cdp = await page.context().newCDPSession(page); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
console.log("init, suspended context, CPU slowed 4x:", await page.evaluate(async () => { const { Organ } = await import("./organ.js"); window.ctx = new AudioContext(); window.organ = new Organ(ctx); organ.output.connect(ctx.destination); const t = performance.now(), fr = []; await organ.init((x) => fr.push(x)); return [ctx.state, Math.round(performance.now() - t), "ms, progress monotonic:", fr.every((x, i) => !i || x >= fr[i - 1]), fr.length].join(" "); }));
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
await page.evaluate(() => { document.querySelector("button").onclick = () => ctx.resume(); }); await page.click("button");
console.log(JSON.stringify(await page.evaluate(async () => {
  const w = (ms) => new Promise((r) => setTimeout(r, ms)), o = organ, log = [], st = () => new Promise((r) => { o.onstats = r; o.stats(); }), see = async (n) => { const s = await st(); log.push([n, +o.level.toFixed(4), s.active, +s.sag.toFixed(2), s.queued]); };
  await w(200); await see("rest"); o.setStop("hw-princ8", true); o.setStop("ow-ged8", true); o.noteOn(1, 60); o.noteOn(1, 64); await w(400); await see("2 keys, 1 stop: 2");
  o.setStop("couple", true); await w(300); await see("coupled: 4"); o.noteOn(2, 60); await w(200); await see("same OW key: 4"); o.noteOff(1, 60); await w(400); await see("HW up, OW still held: 3");
  o.setStop("couple", false); await w(400); await see("uncoupled: 2"); o.setSeat("bench", 0.3); await w(800); await see("bench"); o.setSeat("nave", 0.3); await w(800); await see("nave");
  o.noteOn(1, 72); o.noteOff(1, 72); await w(300); await see("tap within one block: 2"); o.schedule([[ctx.currentTime + 5, "on", 1, 50], [ctx.currentTime + 0.1, "bell", 1]]); o.clack(); await w(300); await see("bell, 1 queued"); o.silence(); await w(600); await see("silent: 0"); return log;
})));
await b.close(); server.close();
