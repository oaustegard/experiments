// End-to-end check of web/index.html in headless Chromium on SwiftShader WebGPU.
//
//   node run/check.mjs TOKENIZERS_MJS [steps] [passages]
//
// TOKENIZERS_MJS is a local copy of @huggingface/tokenizers@0.2.0's dist/tokenizers.mjs (the page loads it
// from jsdelivr, which a sandbox may not reach). The page gets a small demo corpus cut from METHODS.md,
// the model from out/e17c-t4-w8L63/ and trains a few steps of 4 pairs. Checked: the page trains and
// scores without errors; the exported adapter reloads into web/engine.js (packed int8 base + LoRA side
// path) and gives the trainer's vectors; the base engine gives the base vectors; queries import; both
// zips are written. out/check/ keeps the adapter, token ids and vectors for run/check_py.py, which
// compares them with the PyTorch reference. SwiftShader is slow: about a minute per training step.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { serve, GPU_ARGS } from "./headless.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [tokenizers, steps = "3", passages = "30"] = process.argv.slice(2);
if (!tokenizers) { console.error("usage: node run/check.mjs TOKENIZERS_MJS [steps] [passages]"); process.exit(2); }
const OUT = path.join(HERE, "out", "check");
fs.mkdirSync(OUT, { recursive: true });
// demo corpus: the first paragraphs of METHODS.md with three or more sentences
const paras = fs.readFileSync(path.join(HERE, "..", "METHODS.md"), "utf8").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim())
  .filter((p) => p.length > 150 && p.length < 420 && p.split(/(?<=[.!?])\s+/).length >= 3).slice(0, Number(passages));
fs.writeFileSync(path.join(OUT, "demo.md"), paras.join("\n\n") + "\n");

const server = await serve();
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: GPU_ARGS });
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); process.stderr.write(`[page] ${m.text()}\n`); });
page.on("pageerror", (e) => errors.push(String(e)));
await page.route("**/tokenizers.mjs", (r) => r.fulfill({ path: tokenizers, contentType: "text/javascript" }));
const q = new URLSearchParams({ model: "/embed-lora-creator/model/", tokenizers: `${origin}/x/tokenizers.mjs`, demo: "/embed-lora-creator/out/check/demo.md" });
await page.goto(`${origin}/embed-lora-creator/web/index.html?${q}`);
await page.waitForFunction(() => window.ELC, null, { timeout: 60000 });
const checks = {};
const ok = (name, pass, detail) => { checks[name] = { pass: !!pass, ...detail }; console.error(`${pass ? "PASS" : "FAIL"} ${name} ${JSON.stringify(detail ?? {})}`); };

await page.click("#demo");
await page.waitForFunction(() => window.ELC.S.chunks.length > 0, null, { timeout: 30000 });
const nChunks = await page.evaluate(() => window.ELC.S.chunks.length);
ok("demo corpus cut into passages", nChunks >= 16, { nChunks });

// queries import: two lines, one with an unknown id
const qres = await page.evaluate(() => {
  const { S, importQueries } = window.ELC;
  importQueries(JSON.stringify({ query: "what goes wrong with concurrency", id: S.chunks[0].id }) + "\n" + JSON.stringify({ query: "nothing", id: "no-such-id" }));
  const r = { n: S.qpairs.length, stat: document.getElementById("qstat").textContent };
  S.qpairs = []; S.qraw = null;
  return r;
});
ok("queries import matches ids and counts the rest as skipped", qres.n === 1 && /1 skipped/.test(qres.stat), qres);

await page.evaluate(([steps]) => {
  const sel = document.getElementById("pairs");
  sel.add(new Option("4", "4")); sel.value = "4";
  document.getElementById("steps").value = steps;
}, [steps]);
const t0 = Date.now();
await page.click("#train");
await page.waitForFunction(() => /^(done|failed)/.test(document.getElementById("status").textContent), null, { timeout: 3600000, polling: 2000 });
const run = await page.evaluate(() => ({ status: document.getElementById("status").textContent, err: document.getElementById("err").textContent,
  run: window.ELC.S.run, table: document.querySelectorAll("#result tr").length }));
ok("the page trains and scores", run.status.startsWith("done") && !run.err && run.table >= 2 && Number.isFinite(run.run?.loss_end), { ...run, wallS: Math.round((Date.now() - t0) / 1000) });

// the exported adapter in the inference engine, against the trainer
const par = await page.evaluate(async () => {
  const { S } = window.ELC, cr = S.creator, dim = cr.dim;
  const { LoraEmbedEngine } = await import("./engine.js");
  const { parseAdapter } = await import("./adapter.js");
  const file = cr.adapterFile(S.run), ad = parseAdapter(file);
  const seqs = [0, 1, 2, 3].map((i) => cr.docSeqs[i]).concat([cr.model.encode("what goes wrong with concurrent calls", cr.model.queryPrompt)]);
  cr.trainer.setParams(ad.flat);                 // the float16 values, as the file holds them
  const vt = await cr.trainer.embed(seqs);
  cr.trainer.setParams(cr.zero);
  const vb = await cr.trainer.embed(seqs);
  const eng = await LoraEmbedEngine.create(S.device, S.model.manifest, S.model.weights, { maxTokens: 1024, maxSeqs: 8 });
  eng.setAdapter(ad);
  const ve = await eng.embed(seqs);
  eng.setAdapter(null);
  const ve0 = await eng.embed(seqs);
  const cos = (a, b) => seqs.map((_, i) => { let s = 0; for (let k = 0; k < dim; k++) s += a[i * dim + k] * b[i * dim + k]; return s; });
  let moved = 0; for (let i = 0; i < ad.flat.length; i++) moved += Math.abs(ad.flat[i] - cr.flat[i]);
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const { modelZip, indexZip } = window.ELC.C;
  return { engineVsTrainer: cos(ve, vt), baseEngineVsTrainer: cos(ve0, vb), adapterVsBase: cos(vt, vb), f16MeanAbsErr: moved / ad.flat.length, bytes: file.length,
    header: ad.header, file: b64(file), seqs, vecs: Array.from(ve), modelZip: modelZip(S.model).length, indexZip: b64(indexZip("check", S.chunks, S.vecs, dim, {})) };
});
ok("the adapter in the packed engine gives the trainer's vectors", Math.min(...par.engineVsTrainer) > 0.99999, { minCos: Math.min(...par.engineVsTrainer) });
ok("the engine without an adapter gives the base vectors", Math.min(...par.baseEngineVsTrainer) > 0.99999, { minCos: Math.min(...par.baseEngineVsTrainer) });
ok("the adapter changes the vectors", Math.max(...par.adapterVsBase) < 0.999999, { cos: par.adapterVsBase.map((x) => Number(x.toFixed(6))) });
ok("adapter file size", par.bytes > 44800 * 2 && par.bytes < 44800 * 2 + 8192, { bytes: par.bytes, rank: par.header.rank });
ok("model and index zips are written", par.modelZip > 11e6 && par.indexZip.length > 1000, { modelZip: par.modelZip });
// the calls of the page's "Using the files" snippet, on a device with default limits
const use = await page.evaluate(async () => {
  const { S, C } = window.ELC;
  const { LoraEmbedEngine } = await import("./engine.js");
  const { parseAdapter } = await import("./adapter.js");
  const device = await (await navigator.gpu.requestAdapter()).requestDevice();
  const errs = [];
  device.addEventListener("uncapturederror", (e) => errs.push(e.error.message));
  const engine = await LoraEmbedEngine.create(device, S.model.manifest, S.model.weights);
  engine.setAdapter(parseAdapter(S.creator.adapterFile(S.run)));
  const q = await engine.embed([S.model.encode(S.chunks[3].text)]);   // a passage as its own query must come back first
  const hits = C.topK(q, S.vecs, 768, 3);
  return { top: hits[0].doc, score: hits[0].score, errs, prompt: document.getElementById("promptText").textContent.length };
});
ok("the usage snippet's calls find a passage on a default device", use.top === 3 && use.score > 0.9999 && !use.errs.length, use);
ok("the agent prompt is shown on the page", use.prompt > 500, { chars: use.prompt });
ok("no page errors", errors.length === 0, { errors: errors.slice(0, 5) });
fs.writeFileSync(path.join(OUT, "adapter.lora"), Buffer.from(par.file, "base64"));
fs.writeFileSync(path.join(OUT, "index.zip"), Buffer.from(par.indexZip, "base64"));
fs.writeFileSync(path.join(OUT, "engine.json"), JSON.stringify({ seqs: par.seqs, vecs: par.vecs }));
await browser.close();
server.close();
const pass = Object.values(checks).every((c) => c.pass);
fs.writeFileSync(path.join(HERE, "results", "check_page.json"), JSON.stringify({ pass, gpu: "swiftshader", steps: Number(steps), checks }, null, 1));
console.log(pass ? "ALL PASS" : "FAILED");
process.exit(pass ? 0 : 1);
