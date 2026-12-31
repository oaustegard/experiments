// Anything to Text with TinyASR in headless Chromium: the real page, worker, engine and packs.
//   node check_page.mjs [CASE ...]     serves the folder holding the two repo checkouts on port 8000
// The page is oaustegard.github.io's local copy and the worker this folder's; the packs come from the model-packs Worker.
// PAGE=<url> opens another copy of the page and LIVE_WORKER=1 uses the published worker, so both together test the live site.
import { createServer } from "node:http";
import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../../.."), WAV = join(HERE, "../cache/wav");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm" };
const server = createServer((q, r) => {
  const f = join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname));
  if (!existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": TYPES[extname(f)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
  createReadStream(f).pipe(r);
}).listen(8000);
const O = "http://localhost:8000", PAGE = process.env.PAGE || `${O}/oaustegard.github.io/web-utilities/anything-to-text.html`;
const W = process.env.LIVE_WORKER ? "" : "tinyworker=" + encodeURIComponent(`${O}/experiments/tinyasr-web/web/worker.js`);
const noGpu = () => { delete Navigator.prototype.gpu; };
const CASES = {
  "no WebGPU: the default model, English chosen": { init: noGpu, q: "lang=en", wav: "ls-clean", want: /distress in his eyes/i, model: "pack:tinyasr" },
  "no WebGPU: auto-detect finds Norwegian": { init: noGpu, q: "", wav: "fleurs-nb_no", want: /ingeniørkorps/i, meta: /language no/ },
  "no WebGPU: auto-detect finds German": { init: noGpu, q: "", wav: "fleurs-de_de", want: /\S/, meta: /language de/ },
  "WebGPU without an adapter: turbo falls back to TinyASR": { init: () => {}, q: "asr=turbo&lang=en&packworker=" + encodeURIComponent(`${O}/experiments/whisper-pack/web/worker.js`), wav: "ls-clean", want: /distress in his eyes/i, meta: /TinyASR/ },
  "Norwegian file, no adapter: identified, then turbo is asked for": { init: () => {}, q: "packworker=" + encodeURIComponent(`${O}/experiments/whisper-pack/web/worker.js`), wav: "fleurs-nb_no", want: /ingeniørkorps/i, meta: /TinyASR.*language no/ },
  "WebGPU: chosen from the menu, Build hidden and Translate off": { init: () => {}, q: "asr=tinyasr&lang=en&task=translate", wav: "ls-clean", want: /distress in his eyes/i, model: "pack:tinyasr", gpuUi: true },
};
const only = process.argv.slice(2);
mkdirSync(join(HERE, "../cache/shots"), { recursive: true });
const browser = await chromium.launch();
if (only[0] === "speed") {   // node check_page.mjs speed MODEL LANG WAV [RUNS]: the page's own "compute" seconds, one download for all runs
  const [, model, lang, wav, runs = "3"] = only, page = await browser.newPage({ ignoreHTTPSErrors: true }), compute = [];
  await page.addInitScript(noGpu);
  await page.goto(`${PAGE}?mode=transcribe&${W}&asr=${model}&lang=${lang}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("#model")?.options.length > 2);
  await page.setInputFiles("#file", join(WAV, wav + ".wav"));
  for (let i = 0; i < +runs; i++) {
    await page.waitForFunction(() => !document.querySelector("#tr-run").disabled);
    await page.click("#tr-run");
    await page.waitForFunction(() => !/Done in/.test(document.querySelector("#tr-status").textContent));
    await page.waitForFunction(() => /Done in|Error|failed:/.test(document.querySelector("#tr-status").textContent), null, { timeout: 200000 });
    const [status, meta] = await page.evaluate(() => ["#tr-status", "#metaline"].map((q) => document.querySelector(q).textContent));
    if (!/Done in/.test(status)) { console.error(status); process.exit(1); }
    compute.push(+meta.match(/([\d.]+)s compute/)[1]);
  }
  console.log(JSON.stringify({ model, lang, wav, compute_s: compute, median_s: [...compute].sort((x, y) => x - y)[compute.length >> 1] }));
  await browser.close(); server.close(); process.exit(0);
}
let bad = 0;
for (const [name, c] of Object.entries(CASES)) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 1200 }, ignoreHTTPSErrors: true }), page = await ctx.newPage(), logs = [];
  page.on("console", (m) => logs.push(m.text())); page.on("pageerror", (e) => logs.push("PAGEERROR " + e.message));
  await page.addInitScript(c.init);
  const fails = [];
  try {
    await page.goto(`${PAGE}?mode=transcribe&${W}&${c.q}`, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => document.querySelector("#model")?.options.length > 2);
    const ui = await page.evaluate(() => ({ model: document.querySelector("#model").value, badge: document.querySelector("#device").textContent,
      build: getComputedStyle(document.querySelector("#build-wrap")).display, tr: document.querySelector("#task input[value=translate]").disabled,
      task: document.querySelector("#task input:checked").value, note: document.querySelector("#tech-note")?.textContent }));
    if (c.model && ui.model !== c.model) fails.push("model " + ui.model);
    if (c.model && !(ui.build === "none" && ui.tr && ui.task === "transcribe" && /CPU/.test(ui.badge))) fails.push("controls " + JSON.stringify(ui));
    await page.setInputFiles("#file", join(WAV, c.wav + ".wav"));
    const t0 = Date.now();
    await page.click("#tr-run");
    const seen = new Set();
    const watch = setInterval(async () => { try { seen.add((await page.textContent("#tr-status")).replace(/[\d.]+/g, "#")); } catch {} }, 150);
    await page.waitForFunction(() => /Done in|Error|failed:/.test(document.querySelector("#tr-status").textContent), null, { timeout: 100000 });
    clearInterval(watch);
    const out = await page.evaluate(() => ({ status: document.querySelector("#tr-status").textContent, meta: document.querySelector("#metaline").textContent, text: document.querySelector("#segments").innerText }));
    if (!c.want.test(out.text)) fails.push("text: " + out.text.slice(0, 300));
    if (c.meta && !c.meta.test(out.meta)) fails.push("meta: " + out.meta);
    console.log(`${fails.length ? "FAIL" : "ok  "} ${name}  (${((Date.now() - t0) / 1000).toFixed(1)} s)\n     ${out.status} | ${out.meta}\n     statuses: ${[...seen].join(" | ")}\n     ${out.text.replace(/\s+/g, " ").slice(0, 420)}`);
    if (ui.note && c.model) console.log("     note:", ui.note);
    await page.screenshot({ path: join(HERE, "../cache/shots", name.replace(/\W+/g, "-") + ".png") });
  } catch (e) { fails.push(e.message.split("\n")[0]); console.log("FAIL " + name); }
  if (fails.length) { bad++; console.log("     ", fails.join("\n      "), "\n      log:", logs.slice(-14).join("\n           ")); }
  await ctx.close();
}
// Failures and recoveries. `down` holds the URL parts that cannot be reached at the moment.
const PW = "packworker=" + encodeURIComponent(`${O}/experiments/whisper-pack/web/worker.js`);
const FLOWS = {
  "failure: the engine is out of reach, and the next run works": async (f) => {
    await f.open("lang=en", noGpu); f.down = ["tinyasr-web/web/", "huggingface.co"];
    f.expect(/^Error/, await f.run());
    f.down = [];
    f.expect(/Done in/, await f.run());
  },
  "failure: after a comparison that cannot load, the first model runs again": async (f) => {
    await f.open("asr=tinyasr&lang=en", noGpu); f.down = ["huggingface.co"];
    f.expect(/Done in/, await f.run());
    f.expect(/Comparison failed/, await f.compare("onnx-community/whisper-tiny"));
    await f.page.selectOption("#asr-vs", "");
    f.expect(/Done in/, await f.run());
  },
  "failure: a comparison whose replacement is the first model says so": async (f) => {
    await f.open("asr=turbo&lang=en&" + PW, () => {});
    f.expect(/Done in/, await f.run());
    f.expect(/Comparison failed.*replacement is the model that made this transcript/, await f.compare("pack:small"));
  },
  "failure: a replaced comparison names the model that ran": async (f) => {
    await f.open("asr=turbo&lang=en&packworker=" + encodeURIComponent(`${O}/experiments/tinyasr-web/test/stub_pack_worker.js`), () => {});
    f.expect(/Done in/, await f.run());
    f.expect(/Compared with TinyASR/, await f.compare("pack:small"));
    f.expect(/TinyASR/, await f.page.textContent("#cmp-rows .head"));
  },
};
for (const [name, flow] of Object.entries(FLOWS)) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true }), page = await ctx.newPage(), said = [];
  const settled = (re) => page.waitForFunction((r) => new RegExp(r).test(document.querySelector("#tr-status").textContent) && !document.querySelector("#tr-run").disabled, re, { timeout: 60000 });
  const f = { page, down: [], expect: (re, t) => { said.push(t); if (!re.test(t)) throw new Error(`wanted ${re}, got: ${t}`); },
    open: async (q, init) => {
      await ctx.route("**/*", (r) => f.down.some((d) => r.request().url().includes(d)) ? r.abort() : r.continue());
      await page.addInitScript(init);
      await page.goto(`${PAGE}?mode=transcribe&${W}&${q}`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => document.querySelector("#model")?.options.length > 2);
      await page.setInputFiles("#file", join(WAV, "ls-clean.wav"));
    },
    run: async () => { await page.evaluate(() => { document.querySelector("#tr-status").textContent = ""; }); await page.click("#tr-run"); await settled("Done in|Error|failed"); return page.textContent("#tr-status"); },
    compare: async (id) => { await page.selectOption("#asr-vs", id); await settled("Compared with|Comparison failed"); return page.textContent("#tr-status"); } };
  try { await flow(f); console.log(`ok   ${name}\n     ${said.join(" | ")}`); }
  catch (e) { bad++; console.log(`FAIL ${name}\n     ${e.message.split("\n")[0]}\n     ${said.join(" | ")}`); }
  await ctx.close();
}
await browser.close(); server.close();
process.exit(bad ? 1 : 0);
