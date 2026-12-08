// The decoder's checks, in headless Chromium on SwiftShader (Chrome's software GPU):
//   1. every kernel parity case of test/decoder_ops.mjs (float64 references, tiny random model);
//   2. web/decoder.js with a real pack against a run/ref.py case (test/decoder.html), fed the reference's image rows.
//
//   node test/check_decoder.mjs [--pack q4] [--ref icon512-q4] [--gen 32] [--no-ops] [--ops-only] [--out results/x.json]
//                               [--timeout 3600] [--limits max]
//   node test/check_decoder.mjs --smoke [--pack q4] [--gen 10]
//      no reference needed: the real pack on made-up image rows, the engine checked against itself (the decode kernels
//      against the prefill kernels at the same position, readback batch sizes, a seeded sampling replay)
//
// Prints, per dumped intermediate, max |gpu - ref| / max |ref| (bar: 1e-3), whether the prefill argmax matches, how
// many of the first --gen greedy ids match (bar: all), and the dispatches per decode step. Exits 0 when everything
// passes, 1 on a failure, 3 when the pack or the reference case is not there yet. SwiftShader's timings say nothing
// about a real GPU.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve, launch, runOpsHeadless } from "./decoder_ops.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const has = (k) => process.argv.includes("--" + k);
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const pack = arg("pack", "q4"), ref = arg("ref", "icon512-q4"), gen = +arg("gen", "32"), BAR = 1e-3;
let failed = false;

if (!has("no-ops")) {
  const ops = await runOpsHeadless(ROOT, arg("ops", ""));
  if (ops.error) { console.error(ops.error); process.exit(2); }
  const bad = ops.results.filter((r) => !r.pass);
  console.log(`kernel cases: ${ops.results.length - bad.length}/${ops.results.length} pass on ${ops.device}` + (bad.length ? " -- FAILED: " + bad.map((r) => r.name).join(", ") : ""));
  failed = failed || bad.length > 0 || !ops.results.length;
}
if (has("ops-only")) process.exit(failed ? 1 : 0);

const smoke = has("smoke");
const need = [`out/packs/${pack}/manifest.json`, ...(smoke ? [] : [`out/ref/${ref}/meta.json`, `out/ref/${ref}/img_rows.npy`, `out/ref/${ref}/greedy_ids.npy`])];
const missing = need.filter((f) => !fs.existsSync(path.join(ROOT, f)));
if (missing.length) { console.log("not there yet: " + missing.join(", ")); process.exit(failed ? 1 : 3); }

const { server, url } = await serve(ROOT), browser = await launch();
let res;
try {
  const page = await browser.newPage();
  page.on("console", (m) => console.log("  [page]", m.text().slice(0, 600)));
  page.on("pageerror", (e) => console.log("  [page error]", e.message));
  const extra = ["limits", "maxctx", "batch", "temp", "seed", "kv32"].filter((k) => arg(k)).map((k) => `&${k}=${arg(k)}`).join("");
  await page.goto(`${url}/test/decoder.html?pack=${pack}&ref=${ref}&gen=${smoke ? arg("gen", "10") : gen}${extra}${smoke ? "&smoke=1" : ""}`);
  await page.waitForFunction("window.__result !== null", null, { timeout: +arg("timeout", "3600") * 1000, polling: 2000 });
  res = await page.evaluate("window.__result");
} catch (e) { console.log("the page did not finish: " + String(e.message || e).split("\n")[0]); process.exitCode = 1; } finally { await browser.close(); server.close(); }
if (!res) process.exit(1);

if (arg("out")) fs.writeFileSync(path.resolve(ROOT, arg("out")), JSON.stringify(res, null, 1));
if (res.error) { console.log(res.error); process.exit(1); }
if (smoke) {
  const s = res.smoke, d = s.decodeVsPrefill;
  console.log(`\n${pack} pack (${res.packScheme}) with no reference, on ${res.device}: ${res.weightMB} MB of decoder weights, ${res.shaders} shaders`);
  console.log(`greedy ids from made-up image rows (${s.promptTokens} prompt tokens): ${s.ids.join(" ")}   (stopped: ${s.stopped})`);
  console.log(`prefill logits finite: ${s.prefillFinite}`);
  if (d) {
    console.log(`decode kernels vs prefill kernels, logits of token ${s.ids.length - 1}: max |diff| / max |ref| ${Number(d.rel).toExponential(2)}, ids ${d.decodeId} / ${d.prefillId} (top-1 minus top-2 ${d.margin})`);
    console.log(`readback batch 3 gives the same ids as batch 16: ${s.batchIndependent}; seeded sampling replays across batch sizes: ${s.sampled.replayEqual} (seed 7: ${s.sampled.seed7.join(" ")}; seed 8: ${s.sampled.seed8.join(" ")})`);
  } else console.log("the model stopped at once: nothing to compare");
  console.log(`dispatches per decode step: ${s.dispatchesPerStep} (expected ${s.expectedDispatches})`);
  console.log(`SwiftShader: prefill ${s.prefillMs} ms, decode ${s.msPerToken} ms/token (not a GPU timing)`);
  const ok = !res.gpuError && s.prefillFinite && d && d.decodeFinite && d.rel <= BAR && d.decodeId === d.prefillId && s.batchIndependent && s.sampled.replayEqual
    && s.dispatchesPerStep === s.expectedDispatches;
  if (res.gpuError) console.log("GPU error: " + res.gpuError);
  console.log(ok && !failed ? "SMOKE PASS" : "SMOKE FAILED");
  process.exit(ok && !failed ? 0 : 1);
}
console.log(`\n${pack} pack (${res.packScheme}) against out/ref/${ref} (S ${res.case.S}, ${res.case.promptTokens} prompt tokens, ${res.case.imageLen} image rows) on ${res.device}`);
console.log(`decoder weights ${res.weightMB} MB, KV cache ${res.kv}, ${res.shaders} shaders, storage binding limit ${res.limits.binding} B`);
console.log("max |gpu - ref| / max |ref|   (bar 1e-3)");
for (const name of ["prompt_embeds", "dec_h0", "dec_h1", "dec_h11", "router1", "logits_last"]) {
  const r = res[name], ok = r && r.rel <= BAR;
  failed = failed || !ok;
  console.log(`  ${name.padEnd(14)} ${r ? Number(r.rel).toExponential(2) : "missing"}   ${ok ? "ok" : "FAIL"}   (max |diff| ${r?.maxdiff}, max |ref| ${r?.maxref}, ${r?.n} values${r?.rows ? `; per position: ${r.rows.over}/${r.rows.n} over the bar, worst ${r.rows.worst} at ${r.rows.worstRow}, next ${r.rows.second}, median ${r.rows.median}` : ""})`);
}
const am = res.argmax.gpu === res.argmax.ref;
console.log(`prefill argmax: gpu ${res.argmax.gpu}, ref ${res.argmax.ref}   ${am ? "match" : "MISMATCH"}   (reference top-1 minus top-2 logit: ${res.argmax.refMargin})`);
const c = res.router1_choice;
console.log(`layer-1 top-${c ? "k" : "?"} expert sets: ${c.tokens - c.differ}/${c.tokens} tokens equal to the reference's; smallest 6th-vs-7th logit gap ${c.minLogitGap}, under 0.05 for ${c.gapUnder0_05} tokens, under 0.005 for ${c.gapUnder0_005}`);
if (res.routerGaps) {
  const w = res.dec_h11?.rows?.worstRow;
  console.log("our own 6th-vs-7th router logit gap per MoE layer, smallest over the prompt (position)" + (w !== undefined ? ` | at position ${w}, where dec_h11 is furthest off` : "") + ":");
  console.log("  " + Object.entries(res.routerGaps).map(([k, o]) => `${k.replace("router", "L")} ${o.min} (${o.at})${w !== undefined ? " | " + o.per[w] : ""}`).join("\n  "));
}
const g = res.greedy, want = Math.min(gen, g.ref.length), gok = g.same >= Math.min(want, g.wanted);
console.log(`greedy ids: ${g.same}/${want} of the first ${want} match   ${gok ? "ok" : "FAIL"}   (${g.n} generated, stopped: ${g.stopped})`);
if (!gok) console.log(`  gpu ${g.ids.slice(0, want).join(" ")}\n  ref ${g.ref.slice(0, want).join(" ")}`);
console.log(`dispatches per decode step: ${res.dispatchesPerStep}`);
console.log(`SwiftShader: prefill ${res.prefillMs} ms, decode ${res.msPerToken} ms/token (not a GPU timing)`);
if (res.gpuError) { console.log("GPU error: " + res.gpuError); failed = true; }
failed = failed || !am || !gok;
console.log(failed ? "FAILED" : "PASS");
process.exit(failed ? 1 : 0);
