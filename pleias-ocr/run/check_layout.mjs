// The math reader and the layout stage against the recorded Python results, with the nets answered from the tape.
//   node run/check_layout.mjs FX [BUNDLE] [PAGE ...]
// BUNDLE is the reference's fp32 onnx folder (configs and rel2_gemb.npy), by default pleias/repo/onnx beside FX.
// Prints one line per stage: cases, differing, largest difference, the pages that miss and the first miss. Exits 1
// on any miss, on a stage that ran no case, and when the tape has calls left over. Single-line strips have no layout
// stage upstream, so for them only the math stages run; they are named in the output.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadPage, listPages } from "./fx.mjs";
import { createTapeNets } from "./nets-tape.mjs";
import { setExceptions } from "../web/uprops.js";
import { MathReader } from "../web/math1d.js";
import { assemble } from "../web/layout.js";
import { toMarkdown } from "../web/markdown.js";

const [fx, ...rest] = process.argv.slice(2);
if (!fx) { console.error("usage: node run/check_layout.mjs FX [BUNDLE] [PAGE ...]"); process.exit(1); }
const bundle = rest[0] && existsSync(join(rest[0], "manifest.json")) ? rest.shift() : resolve(fx, "../pleias/repo/onnx");
const json = (f) => JSON.parse(readFileSync(f, "utf8")), config = (name) => json(join(bundle, name));
setExceptions(json(new URL("../web/uexc.json", import.meta.url)));
const cfg = config("manifest.json").defaults, vocab = config("math1d_v2_vocab.json"), mcfg = config("math1d_v2_config.json");
const pregate = config("pregate_v0.json"), accept = config("accept_v2.json");
const npy = readFileSync(join(bundle, "rel2_gemb.npy")), at = 10 + npy.readUInt16LE(8);
if (!npy.toString("latin1", 10, at).includes("'<f4', 'fortran_order': False, 'shape': (4096, 192)")) throw new Error("rel2_gemb.npy has another layout");
const gemb = new Float32Array(new Uint8Array(npy.subarray(at)).buffer);

const TOL = 1e-5;
// Crop pixels may differ from OpenCV's IPP cubic (PLAN.md 4.1: at most 0.02% of them); every other net input is bit for bit
const LOOSE = { mathEnc: 2e-4 };
const STAGES = ["math select", "math features", "math gate z", "math conf", "math text", "lines after", "sort", "features",
  "text embedding", "rule maps", "order", "groups", "cell groups", "tables", "continued", "layout lines", "doc", "markdown", "furniture", "tape"];
const tally = new Map(STAGES.map((s) => [s, { cases: 0, diff: 0, max: 0, pages: new Set(), first: "" }]));
const show = (v) => (JSON.stringify(v) ?? "undefined").slice(0, 200);
function put(stage, page, ok, note, cases = 1, diff = ok ? 0 : 1) {
  const t = tally.get(stage);
  t.cases += cases;
  if (ok) return;
  t.diff += diff;
  t.pages.add(page);
  t.first ||= `${page}: ${note}`;
}
// the path of the first difference, or null
function differs(want, got, path = "") {
  if (Object.is(want, got) || want === got) return null;
  if (want && got && typeof want === "object" && typeof got === "object" && Array.isArray(want) === Array.isArray(got)) {
    for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
      if (!Object.hasOwn(want, k) || !Object.hasOwn(got, k)) return `${path}.${k} only in ${Object.hasOwn(want, k) ? "Python" : "JS"}`;
      const d = differs(want[k], got[k], `${path}.${k}`);
      if (d) return d;
    }
    return null;
  }
  return `${path || "value"}: Python ${show(want)}, JS ${show(got)}`;
}
const equal = (stage, page, want, got) => { const d = differs(want, got); put(stage, page, !d, d); };
function close(stage, page, want, got, tol = TOL) {
  let diff = want.length === got.length ? 0 : 1, first = diff ? `Python has ${want.length} values, JS ${got.length}` : "";
  for (let i = 0; i < Math.min(want.length, got.length); i++) {
    const d = Math.abs(want[i] - got[i]);
    if (d <= tol) { tally.get(stage).max = Math.max(tally.get(stage).max, d); continue; }
    diff++;
    first ||= `value ${i}: Python ${want[i]}, JS ${got[i]}`;
  }
  put(stage, page, !diff, first, Math.max(want.length, got.length), diff);
}

const lineIn = ({ fl_cont, rec_emb, fl_draft, fl_acc_z, ...l }) => ({ ...l });
const lineOut = ({ emb, flCont, ...l }) => ({ ...l, ...(flCont ? { fl_cont: true } : {}) });
const lineRef = ({ fl_draft, fl_acc_z, ...l }) => l;          // upstream's debugging keys, which nothing reads

async function check(name) {
  const page = loadPage(join(fx, name)), gray3 = page.get("gray_rot"), gray = { w: gray3.dims[1], h: gray3.dims[0], data: gray3.data };
  const nets = createTapeNets(page, { only: ["mathEnc", "mathStep", "rel2"], loose: LOOSE });
  const math = new MathReader(nets, vocab, mcfg, pregate, accept, cfg), trace = (math.trace = {});
  let lines = [];
  if (page.has("math.lines_before")) {
    const emb = page.get("lines.emb"), has = page.get("lines.has_emb").data, d = emb.dims[1];
    lines = page.get("math.lines_before").map((l, i) => ({ ...lineIn(l), emb: has[i] ? emb.data.slice(i * d, (i + 1) * d) : null }));
    const n = await math.apply(gray, lines), acc = page.get("math.accept");
    equal("math select", name, [page.get("math.sel"), page.get("math.kept"), page.get("math.n")], [trace.sel, trace.kept, n]);
    close("math features", name, [...page.get("math.pre_feats").data, ...page.get("math.feats").data], [...trace.pre, ...trace.accept].flatMap((t) => t.f));
    close("math gate z", name, [...page.get("math.pre_z").data, ...acc.map((a) => a.z)], [...trace.pre, ...trace.accept].map((t) => t.z), 1e-4);
    if (page.has("math.read0") && !page.get("math.read0").force) reads(name, page.get("math.read0").out, trace.read ?? []);
    equal("lines after", name, page.get("math.lines_after").map(lineRef), lines.map(lineOut));
  }
  if (!page.has("layout.doc")) return "strip";

  const readCrops = math.readCrops.bind(math), cont = [];
  math.readCrops = async (...a) => { const r = await readCrops(...a); cont.push(r); return r; };
  const args = page.get("layout.args"), t = {};
  const out = await assemble(nets, gray, lines, page.get("regs"), { gemb, cfg, math, hwPage: args.hw_page, f64: args.f64, trace: t });
  if (page.has("layout.f")) {
    const mask = (m) => m.data;
    equal("sort", name, page.get("layout.sort"), t.sort);
    close("features", name, page.get("layout.f").data, t.f);
    close("text embedding", name, page.get("layout.ge").data, t.ge);
    close("rule maps", name, page.get("layout.hr").data, mask(t.maps.hr), 0);
    close("rule maps", name, page.get("layout.vr").data, mask(t.maps.vr), 0);
    equal("order", name, page.get("layout.order"), t.order);
    equal("groups", name, page.get("layout.grp"), t.grp);
    equal("cell groups", name, page.get("layout.cellg"), t.cellg);
    const tables = page.get("tables");
    if (tables.length !== t.tables.length) put("tables", name, false, `Python built ${tables.length}, JS ${t.tables.length}`);
    else tables.forEach((w, k) => equal("tables", name, w.result, t.tables[k]));
    equal("continued", name, page.get("layout.cont"), t.cont);
    const first = page.has("math.read0") && !page.get("math.read0").force ? 1 : 0;
    cont.forEach((r, k) => reads(name, page.get(`math.read${k + first}`).out, r));
    equal("layout lines", name, page.get("layout.lines").map(lineRef), out.lines.map(lineOut));
  }
  equal("doc", name, page.get("layout.doc"), out.doc);
  // Turning the boxes back does not touch the text, so turned pages are compared too
  equal("markdown", name, page.get("markdown"), toMarkdown(out.doc));
  equal("furniture", name, page.get("markdown_furniture"), toMarkdown(out.doc, true));
  nets.done();
  put("tape", name, true, "", nets.calls);
  for (const d of nets.differences) pixels.push(`${name} ${d.call}: ${d.count} of ${d.total}, by up to ${d.max.toFixed(4)}`);
  return "";
}
function reads(name, want, got) {
  close("math conf", name, want.map((r) => r[1]), got.map((r) => r[1]));
  want.forEach((r, k) => equal("math text", name, r[0], got[k]?.[0]));
}

const pixels = [], strips = [], all = listPages(fx), pages = rest.length ? rest : all, t0 = Date.now();
for (const name of pages) {
  try { if (await check(name) === "strip") strips.push(name); }
  catch (e) { put("tape", name, false, e.name === "TapeMismatch" ? e.message : e.stack); }
}

let bad = 0;
for (const [stage, t] of tally) {
  if (t.diff || !t.cases) bad++;
  console.log(`${stage.padEnd(15)} cases ${String(t.cases).padStart(9)}   differing ${String(t.diff).padStart(6)}   max ${t.max.toExponential(1)}`
    + (t.cases ? "" : "   nothing ran") + (t.diff ? `   pages ${[...t.pages].join(" ")}\n  first ${t.first}` : ""));
}
console.log(`${pages.length} pages in ${((Date.now() - t0) / 1000).toFixed(1)} s; without a layout stage upstream (single-line strips): ${strips.join(" ") || "none"}`);
console.log(`math crops with pixels that differ from OpenCV's: ${pixels.length ? "\n  " + pixels.join("\n  ") : "none"}`);
process.exit(bad ? 1 : 0);
