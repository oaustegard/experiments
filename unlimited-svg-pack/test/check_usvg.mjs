// End to end in headless Chromium on SwiftShader: web/usvg.js with a real pack, called the way web/app.js calls it
// (USVG.load(device, packUrl, { onProgress, signal }) then model.svg(pixels, { temperature, maxTokens, seed, size,
// signal, onText })), on the reference case's pixels.npy. Vision, decoder and detokenizer all run; the generated ids
// must equal the reference's greedy_ids.npy, and the text must equal web/tokenizer.js's decode of those ids.
//
//   node test/check_usvg.mjs [--pack q4] [--ref icon512-q4] [--gen 160] [--ngram 20] [--ablate 3-8 --alpha 1 --where attn] [--timeout 3600] [--out results/x.json]
//
// Exits 0 on a pass, 1 on a failure, 3 when the pack, the vocabulary or the reference case is not there yet.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve, launch } from "./decoder_ops.mjs";
import { Tokenizer } from "../web/tokenizer.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const pack = arg("pack", "q4"), ref = arg("ref", "icon512-q4"), gen = +arg("gen", "160");

const need = [`out/packs/${pack}/manifest.json`, "out/vocab.json", `out/ref/${ref}/meta.json`, `out/ref/${ref}/pixels.npy`, `out/ref/${ref}/greedy_ids.npy`];
const missing = need.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length) { console.log("not there yet: " + missing.join(", ")); process.exit(3); }

const REPO = path.resolve(ROOT, ".."), EXP = path.basename(ROOT);   // vision-kernels.js imports ../../_lib/wgsl
const { server, url } = await serve(REPO), browser = await launch();
let res;
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 600)));
  page.on("pageerror", (e) => console.log("  [page error]", e.message));
  await page.goto(`${url}/${EXP}/test/usvg.html?pack=${pack}&ref=${ref}&gen=${gen}${arg("maxctx") ? "&maxctx=" + arg("maxctx") : ""}${arg("ngram") ? "&ngram=" + arg("ngram") : ""}${arg("capture") ? "&capture=" + arg("capture") + "&every=" + arg("every", "4") : ""}${arg("ablate") ? "&ablate=" + arg("ablate") + "&alpha=" + arg("alpha", "1") + "&where=" + arg("where", "attn") : ""}`);
  await page.waitForFunction("window.__result != null", null, { timeout: +arg("timeout", "3600") * 1000, polling: 2000 });
  res = await page.evaluate("window.__result");
} catch (e) { console.log("the page did not finish: " + String(e.message || e).split("\n")[0]); } finally { await browser.close(); server.close(); }
if (!res) { console.log("FAILED: the page gave no result"); process.exit(1); }
if (arg("out")) fs.writeFileSync(path.resolve(ROOT, arg("out")), JSON.stringify(res, null, 1));
if (res.error) { console.log(res.error); process.exit(1); }

const o = res.out;
console.log(`\n${pack} pack (${res.scheme}) through web/usvg.js on out/ref/${ref}/pixels.npy, on ${res.device}`);
const idsOk = res.same === res.refIds.length && res.ids.length === res.refIds.length;
console.log(`greedy ids: ${res.same}/${res.refIds.length} match the reference   ${idsOk ? "ok" : "FAIL"}   (${res.ids.length} generated, stopped: ${o.stopped})`);
if (!idsOk) console.log(`  first difference at ${res.same}: gpu ${res.ids.slice(res.same, res.same + 8).join(" ")} | ref ${res.refIds.slice(res.same, res.same + 8).join(" ")}`);
const stopOk = !res.refEndedAtEos || o.stopped === "eos";
console.log(`stopped: ${o.stopped}   ${stopOk ? "ok" : "FAIL (the reference ended at eos)"}`);
const tok = await Tokenizer.load(path.join(ROOT, "out/vocab.json")), d = tok.decoder();
let text = "";
for (const id of res.refIds) text += d.push(id);
text += d.flush();
const textOk = res.text === text;
console.log(`text: ${res.text.length} chars, ${textOk ? "equal to" : "DIFFERENT from"} the detokenized reference ids   ${textOk ? "ok" : "FAIL"}`);
const shapeOk = o.textType === "string" && ["text", "tokens", "tokPerS", "stopped"].every((k) => o.keys.includes(k)) && o.tokens === res.ids.length
  && res.onText.calls > 0 && res.onText.lastEqualsFinal && res.onText.lastN === res.ids.length;
console.log(`result shape for app.js ({ text, tokens, tokPerS, stopped }, onText(text, tokens) ending on the final text): ${shapeOk ? "ok" : "FAIL " + JSON.stringify({ keys: o.keys, onText: res.onText })}`);
console.log(`dispatches per decode step: ${res.dispatchesPerStep}`);
console.log(`SwiftShader: load ${res.loadMs} ms, vision ${o.visionMs} ms, prefill ${o.prefillMs} ms, decode ${o.decodeMs} ms (not GPU timings)`);
console.log(res.text.split("\n").slice(0, 4).join("\n") + "\n  ...");
if (res.gpuError) console.log("GPU error: " + res.gpuError);
if (res.capture) console.log("capture norms [layer, row, |x|]: " + JSON.stringify(res.capture.norms));
const ok = idsOk && stopOk && textOk && shapeOk && !res.gpuError;
console.log(ok ? "PASS" : "FAILED");
process.exit(ok ? 0 : 1);
