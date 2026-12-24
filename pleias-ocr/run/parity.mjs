// Gate A: web/engine.js on onnxruntime-node against the Python run with the same weight files, from the same gray pixels.
//   node run/parity.mjs FX --ort                          the fixture pages: markdown, markdown with furniture, doc
//   node run/parity.mjs --cases DIR --want DIR --ort      other pages: DIR/cases.json is [{name, w, h, opts?}], with the pixels
//                                                         in DIR/gray/NAME.bin; WANT/NAME.json is what opb_eval.py wrote
// Options: --weights DIR   (default: FX/../pleias/repo/onnx; for --cases it must be given)
//          --set int8      compare with the fixtures' Python run on the int8 weights (default weights then FX/../pleias/int8)
//          --pages a,b     only these          --threads N   of onnxruntime, default 1 as in the reference
//          --report FILE   one JSON line per page          --slice k/n   every nth page, from the kth (0-based)
//          --batch N       pages per process, default 40: onnxruntime keeps the largest page's memory for good, and
//                          one process reading 84 mixed pages grew to 7 GB
//          --diagnose      on every fixture page, not only on those that differ
//
// One line per page, exit 1 on any difference. For a fixture page that differs it says where: `first output` is the
// first net call whose result is not Python's to the bit, `first input` the first call that got other inputs, and
// `replay` whether the engine gives Python's document when the nets answer with Python's recorded results; if not, web/
// has a fault. The replay accepts a few pixels off by one gray level in formula and handwriting crops (`loose`), so for
// a page that has them `pythonsCrops` reads it once more on the live nets with Python's pixels in their place:
// identical then means those pixels are the cause, and a difference means rounding inside the nets.
// The tape holds the fp32 run, or the run ref.py recorded for that FX, so --set int8 has no diagnosis.
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { listPages, loadPage } from "./fx.mjs";
import { createOrtNets } from "./nets-ort.mjs";
import { createTapeNets } from "./nets-tape.mjs";
import { PleiasOCR } from "../web/engine.js";
import { toMarkdown } from "../web/markdown.js";

const VALUED = ["--weights", "--set", "--pages", "--threads", "--report", "--slice", "--cases", "--want", "--batch"], FLAGS = ["--ort", "--diagnose"];
const args = process.argv.slice(2), opt = (k, d = null) => (args.includes(k) ? args[args.indexOf(k) + 1] : d), flag = (k) => args.includes(k);
const plain = args.filter((a, i) => !a.startsWith("--") && !VALUED.includes(args[i - 1])), unknown = args.filter((a) => a.startsWith("--") && ![...VALUED, ...FLAGS].includes(a));
const [fx] = plain, cases = opt("--cases"), set = opt("--set", "fp32");
const weights = opt("--weights", fx && join(fx, set === "int8" ? "../pleias/int8" : "../pleias/repo/onnx"));
if (unknown.length || plain.length > 1 || !fx === !cases || (cases && !opt("--want")) || !weights || !flag("--ort") || !["fp32", "int8"].includes(set)) {
  console.error(`${unknown.length ? `unknown: ${unknown}\n` : ""}usage: node run/parity.mjs FX --ort [--set int8] | --cases DIR --want DIR --weights DIR --ort   (more options in the header)`);
  process.exit(2);
}

const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const fetchBytes = async (url) => new Uint8Array(readFileSync(url.startsWith("file:") ? fileURLToPath(url) : url));
const load = (nets) => PleiasOCR.load(weights, { nets, fetchBytes });

// the path of the first difference, or null
const show = (v) => (JSON.stringify(v) ?? "nothing").slice(0, 120);
function differs(want, got, path = "") {
  if (want === got) return null;
  if (want && got && typeof want === "object" && typeof got === "object" && Array.isArray(want) === Array.isArray(got)) {
    for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) {
      const d = differs(want[k], got[k], `${path}.${k}`);
      if (d) return d;
    }
    return null;
  }
  if (typeof want === "string" && typeof got === "string") {                // long texts: from just before the first difference
    let i = 0;
    while (want[i] === got[i]) i++;
    const cut = (t) => t.slice(Math.max(0, i - 20), i + 60);
    return `${path.slice(1)}: at character ${i} Python ${show(cut(want))}, JS ${show(cut(got))}`;
  }
  return `${path.slice(1)}: Python ${show(want)}, JS ${show(got)}`;
}
const compare = (want, got) => Object.fromEntries(Object.keys(want).map((k) => [k, differs(want[k], got[k], "." + k)]));
const results = (r) => ({ markdown: toMarkdown(r.doc), furniture: toMarkdown(r.doc, true), doc: r.doc });
const same = (c) => Object.values(c).every((d) => !d);

// Backend nets that check each call against the tape as they go; seen gets the first differing output and input
// crops: a fixture page whose recorded pixels replace ours in the calls that LOOSE lets differ
function watched(nets, tape, seen, crops = null) {
  const at = () => { const e = tape.next(); return e ? `net${e.k} ${e.name}${e.group ? ":" + e.group : ""}` : "past the end"; };
  const outputs = (where, got, want) => {
    const parts = ArrayBuffer.isView(want) ? { out: [got, want] } : Object.fromEntries(Object.keys(want).map((k) => [k, [got[k], want[k]]]));
    for (const [k, [g0, w0]] of Object.entries(parts)) {
      if (w0 === null || g0 === null) continue;
      const w = ArrayBuffer.isView(w0) ? w0 : [w0], g = ArrayBuffer.isView(g0) ? g0 : [g0];
      let n = 0, max = 0;
      for (let i = 0; i < w.length; i++) if (g[i] !== w[i] && !(want.ids && want.ids.length === w.length && want.ids[i] === -1)) { n++; max = Math.max(max, Math.abs(g[i] - w[i])); }
      if (!n) continue;
      seen.differing++;
      seen.output ??= `${where} ${k}: ${n} of ${w.length}, by up to ${max.toExponential(1)}`;
      if (w0 instanceof Int32Array) seen.ids ??= `${where} ${k}: ${n} of ${w.length}`;
    }
  };
  const call = (name) => async (...a) => {
    const where = at(), pair = name === "mathStep" ? a[0] : null, rest = a.slice(1);
    let want = null;
    if (!seen.input) {
      try { want = await tape[name](...(pair ? [pair.tape, ...rest] : a)); } catch (e) { if (e.name !== "TapeMismatch") throw e; seen.input = e.message; }
    }
    seen.calls++;
    if (crops && want && LOOSE[name === "rec" ? `rec:${a[0]}` : name]) a[name === "rec" ? 1 : 0] = crops.get(`${where.split(" ")[0]}.in_x`).data;
    const got = await nets[name](...(pair ? [pair.net, ...rest] : a));
    if (name === "mathEnc") return { net: got, tape: want };
    if (want) outputs(where, got, want);
    return got;
  };
  const names = ["orientPage", "orientLine", "det", "routeEnc", "routePage", "rec", "mathEnc", "mathStep", "rel2", "linenet"];
  return { ...Object.fromEntries(names.map((n) => [n, call(n)])), ensure: (n) => nets.ensure(n),
    mathFree(s) { nets.mathFree(s.net); if (s.tape) tape.mathFree(s.tape); } };
}

// Crops that the plan lets differ from OpenCV's and Pillow's by a few pixels
const LOOSE = { mathEnc: 2e-4, "rec:hw_latin": 1e-3 };
const reader = async (nets) => { nets.ensure ??= async () => {}; return load(nets); };
async function diagnose(page, gray, want, nets, opts) {
  const seen = { calls: 0, differing: 0 }, out = {};
  const live = await reader(watched(nets, createTapeNets(page, { loose: LOOSE }), seen));
  await live.read(gray, opts);
  Object.assign(out, { calls: seen.calls, differingOutputs: seen.differing, firstOutput: seen.output ?? "none", firstIds: seen.ids ?? "none", firstInput: seen.input ?? "none" });
  const tape = createTapeNets(page, { loose: LOOSE });
  try {
    const c = compare(want, results(await (await reader(tape)).read(gray, opts)));
    tape.done();
    out.replay = same(c) ? "identical" : Object.values(c).find(Boolean);
    if (tape.differences.length) out.loose = tape.differences.map((d) => `${d.call}: ${d.count} of ${d.total} pixels`).join(", ");
  } catch (e) { out.replay = `${e.name}: ${e.message}`; }
  if (out.loose) {
    const swapped = await reader(watched(nets, createTapeNets(page, { loose: LOOSE }), { calls: 0, differing: 0 }, page));
    const c = compare(want, results(await swapped.read(gray, opts)));
    out.pythonsCrops = same(c) ? "identical" : Object.values(c).find(Boolean);
  }
  return out;
}

let names, get;
if (fx) {
  const all = existsSync(join(fx, "pages.json")) ? json(join(fx, "pages.json")) : listPages(fx);
  names = all;
  get = (name) => {
    const page = loadPage(join(fx, name)), g = page.get("gray"), tag = set === "int8" ? "_int8" : "";
    const doc = page.get("doc" + tag), a = page.has("rec.args") ? page.get("rec.args") : {};
    // the int8 run has no recorded furniture markdown: markdown.js equals Python on every recorded doc
    const want = { markdown: page.get("markdown" + tag), furniture: tag ? toMarkdown(doc, true) : page.get("markdown_furniture"), doc };
    return { page: tag ? null : page, gray: { w: g.dims[1], h: g.dims[0], data: g.data }, want, opts: { script: a.script ?? "auto", handwriting: a.handwriting ?? "auto" } };
  };
} else {
  const list = new Map(json(join(cases, "cases.json")).map((c) => [c.name, c]));
  names = [...list.keys()];
  get = (name) => {
    const { w, h, opts = {} } = list.get(name), r = json(join(opt("--want"), `${name}.json`)), data = new Uint8Array(readFileSync(join(cases, "gray", `${name}.bin`)));
    if (data.length !== w * h) throw new Error(`${name}: ${data.length} pixels, not ${w} x ${h}`);
    if (r.error) throw new Error(`Python failed: ${r.error}`);
    const doc = { page: r.page, elements: r.elements };
    return { gray: { w, h, data }, want: { markdown: r.markdown_plain ?? toMarkdown(doc), furniture: r.markdown, doc }, opts };
  };
}
const only = opt("--pages")?.split(","), [slice, of] = (opt("--slice") ?? "0/1").split("/").map(Number);
const missing = (only ?? []).filter((p) => !names.includes(p));
if (missing.length) throw new Error(`no page called ${missing}`);
names = names.filter((n) => !only || only.includes(n)).filter((_, i) => i % of === slice);
const report = opt("--report") ?? join(mkdtempSync(join(tmpdir(), "parity-")), "report.jsonl"), child = process.env.PARITY_CHILD === "1", batch = +opt("--batch", 40);
if (!child) writeFileSync(report, "");
const t0 = performance.now();

if (child || names.length <= batch) await readPages();
else for (let i = 0; i < names.length; i += batch) {
  const own = ["--pages", "--slice", "--report", "--batch"], rest = args.filter((a, k) => !own.includes(a) && !own.includes(args[k - 1]));
  const r = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), ...rest, "--pages", names.slice(i, i + batch).join(","), "--report", report],
    { stdio: "inherit", env: { ...process.env, PARITY_CHILD: "1" } });
  if (r.status !== 0 && r.status !== 1) console.log(`FAIL a batch ended early: ${r.signal ?? `exit ${r.status}`}`);
}
const rows = readFileSync(report, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => names.includes(r.name));
const n = (...keys) => rows.filter((r) => keys.every((k) => r[k] === "same")).length, good = n("markdown", "furniture", "doc");
if (!child) {
  console.log(`${rows.length} of ${names.length} pages read with the weights in ${weights}, ${((performance.now() - t0) / 1000).toFixed(0)} s. `
    + `Identical: markdown ${n("markdown")}, with furniture ${n("furniture")}, doc ${n("doc")}, all three ${good}`);
}
process.exit(names.length && good === names.length ? 0 : 1);

async function readPages() {
  const nets = createOrtNets(weights, { threads: +opt("--threads", 1) }), ocr = await load(nets);
  for (const name of names) {
    let row;
    try {
      const { page, gray, want, opts } = get(name), r = await ocr.read(gray, { regions: true, ...opts }), got = results(r), c = compare(want, got);
      if (r.markdown !== got.markdown) throw new Error("read() and toMarkdown disagree");
      row = { name, ...Object.fromEntries(Object.entries(c).map(([k, d]) => [k, d ?? "same"])), chars: want.markdown.length, lines: r.lines.length, timings: r.timings };
      const ms = Object.entries(r.timings).map(([k, v]) => `${k} ${Math.round(v)}`).join(" ");
      console.log(`${same(c) ? "SAME" : "DIFF"} ${name}: ${want.markdown.length} characters, ${r.lines.length} lines; ms: ${ms}`);
      for (const d of Object.values(c)) if (d) console.log(`     ${d}`);
      if (page && (!same(c) || flag("--diagnose"))) {
        row.cause = await diagnose(page, gray, want, nets, { regions: true, ...opts });
        for (const [k, v] of Object.entries(row.cause)) console.log(`     ${k}: ${v}`);
      }
    } catch (e) {
      row = { name, error: e.stack };
      console.log(`FAIL ${name}: ${e.stack}`);
    }
    appendFileSync(report, JSON.stringify(row) + "\n");
  }
}
