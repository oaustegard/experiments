// Detection, routing and reading (web/det.js, route.js, rec.js, hw.js) against the recorded Python run, PLAN.md T4.
//   node run/check_read.mjs FX [--weights DIR] [--pages 01,02] [--verbose]
// DIR holds vocabs.json and manifest.json (default FX/../pleias/repo/onnx). No model runs: the nets answer from the
// tape, which takes each input only in Python's order and bit for bit. Pixels of the handwriting net's input may
// differ on up to 0.1%, as its crops follow Pillow's polygons.
// Prints one line per stage and page group. A stage is compared wherever its fixture exists, so one that was not
// reached is a miss. Exits 1 on any miss, on a stage without cases, and when a page of pages.json is not there.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listPages, loadPage } from "./fx.mjs";
import { createTapeNets } from "./nets-tape.mjs";
import { setExceptions } from "../web/uprops.js";
import { tightenStrip } from "../web/crops.js";
import { normalizeDark, turnUpright, detectPage, countTextRows, verticalRules } from "../web/det.js";
import { route } from "../web/route.js";
import { readPage } from "../web/rec.js";
import { segmentPage } from "../web/hw.js";

const args = process.argv.slice(2), fx = args[0], opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
if (!fx || fx.startsWith("--")) { console.error("usage: node run/check_read.mjs FX [--weights DIR] [--pages 01,02] [--verbose]"); process.exit(1); }
const json = (f) => JSON.parse(readFileSync(f, "utf8"));
const dir = opt("--weights") ?? join(fx, "../pleias/repo/onnx"), vocabs = json(join(dir, "vocabs.json")), cfg = json(join(dir, "manifest.json")).defaults;
setExceptions(json(new URL("../web/uexc.json", import.meta.url)));

const CONF = 1e-5, QUAD = 1e-9, HAND = 0.001;
const STAGES = ["net calls", "normalizeDark", "turnUpright", "upright page", "boxes", "quads", "regions", "column rules", "one line or page",
  "route boxes", "route", "baselines", "handwriting boxes", "handwriting crops", "route again", "read boxes", "jobs dropped", "chunks",
  "out_main", "out_hw", "fallback 1 lines", "out_fb1", "fallback 2 scripts", "out_fb2", "embeddings"];
const GROUPS = { samples: /^0\d$/, turned: /^(turn|fewlines|skew|land)/, strips: /^strip/, handwriting: /^hand/, scripts: /^(vert|amharic|hindi|telugu)/, "dense and dim": /^(news|dim)/, other: /./ };
const tally = new Map();

// the first difference of two nested values, or null; tol: largest difference allowed between numbers
function differ(got, want, tol = 0, at = "", seen = { max: 0 }) {
  if (typeof want === "number" && typeof got === "number") {
    const d = Math.abs(got - want);
    if (d <= tol) { seen.max = Math.max(seen.max, d); return null; }
    return `${at || "value"} is ${got}, not ${want}`;
  }
  if (ArrayBuffer.isView(want) && got?.length === want.length) {            // quick for pages and masks
    const i = want.findIndex((v, j) => !(Math.abs(got[j] - v) <= tol));
    return i < 0 ? null : `${at}[${i}] is ${got[i]}, not ${want[i]}`;
  }
  if (want !== null && typeof want === "object" && got !== null && typeof got === "object") {
    const a = Object.keys(want), b = Object.keys(got);
    if (a.length !== b.length) return `${at || "value"} has ${b.length} entries, not ${a.length}`;
    for (const k of a) {
      if (!(k in got)) return `${at}.${k} is missing`;
      const d = differ(got[k], want[k], tol, `${at}[${k}]`, seen);
      if (d) return d;
    }
    return null;
  }
  return got === want ? null : `${at || "value"} is ${JSON.stringify(got)}, not ${JSON.stringify(want)}`;
}

function checker(page) {
  const group = Object.keys(GROUPS).find((g) => GROUPS[g].test(page));
  return (stage, got, want, { tol = 0, cases = 1 } = {}) => {
    if (!STAGES.includes(stage)) throw new Error(`no stage ${stage}`);
    const key = `${stage}|${group}`, t = tally.get(key) ?? { cases: 0, max: 0, bad: [] }, seen = { max: 0 };
    const d = got === undefined ? "not reached" : typeof got === "string" && want === null ? got : differ(got, want, tol, "", seen);
    t.cases += cases;
    t.max = Math.max(t.max, seen.max);
    if (d) t.bad.push(`${page}: ${d}`);
    tally.set(key, t);
  };
}

const rowsOf = (t) => Array.from({ length: t.dims[0] }, (_, i) => Array.from(t.data.subarray(i * t.dims[1], (i + 1) * t.dims[1])));
const flat = (r) => ({ script: r.script, math: r.math, hand: r.hand, doc: [r.hwPage, r.docMath], nonText: r.nonText });
const pick = (r, keep) => ({ script: Float32Array.from(keep.flatMap((i) => [...r.script.subarray(i * 4, i * 4 + 4)])), hand: Float32Array.from(keep, (i) => r.hand[i]) });

// engine.predict_image up to the lines, with single_line, script and handwriting on "auto"; got collects every stage
async function run(nets, input, got) {
  let gray = got.norm = normalizeDark(input), boxes, qmap, isStrip = false;
  const { w, h } = gray;
  if (h <= 420 && (w / Math.max(1, h) >= 1.8 || h <= 220)) {
    const d = await detectPage(nets, gray, cfg);
    Object.assign(got, d, { upright: gray });
    ({ boxes, qmap } = d);
    if (countTextRows(boxes, w) <= 1) { isStrip = true; boxes = [tightenStrip(gray, [0, 0, w, h])]; qmap = new Map(); }
  } else {
    const t = await turnUpright(nets, gray, cfg);
    got.orient = { ...t.orient, rot_k: t.rotK };
    gray = got.upright = t.gray;
    const d = await detectPage(nets, gray, cfg, t.cache);
    Object.assign(got, d);
    ({ boxes, qmap } = d);
  }
  got.strip = isStrip;
  got.routeBoxes = isStrip ? [tightenStrip(gray, boxes[0])] : boxes;
  const r = got.route = await route(nets, gray, got.routeBoxes);
  let lines = r, hw = null;
  if (!isStrip) {
    const keep = boxes.flatMap((_, i) => (r.nonText[i] ? [] : [i]));
    boxes = keep.map((i) => boxes[i]);
    lines = pick(r, keep);
    if (r.hwPage >= (cfg.hwdet_t ?? 0.5) && !r.docMath) {
      hw = await segmentPage(nets, gray, (_, v) => { got.baselines = v; });
      got.hw = hw ?? { boxes: [], polys: new Map() };
      if (hw?.boxes.length) { boxes = hw.boxes; lines = got.route2 = await route(nets, gray, boxes); } else hw = null;
    }
  }
  got.readBoxes = boxes;
  const f64 = got.f64 = !isStrip && !hw && boxes.length > 0;
  got.chunks = [];
  const trace = (n, v) => { if (n === "chunk") got.chunks.push(v); else got[n] = v; };
  got.read = await readPage(nets, vocabs, gray, boxes, qmap, lines, { f64, hwPage: !!hw, hwPoly: hw?.polys, strip: isStrip, cfg, trace });
}

let pixels = { diff: 0, total: 0 }, calls = 0;
async function checkPage(name) {
  const P = loadPage(join(fx, name)), check = checker(name), G = (n) => P.get(n), got = {};
  const image = (n) => { const t = G(n); return { w: t.dims[1], h: t.dims[0], data: t.data }; };
  const nets = createTapeNets(P, { only: ["orientPage", "orientLine", "det", "routeEnc", "routePage", "rec", "linenet"], loose: { "rec:hw_latin": HAND } });
  let error = null;
  try { await run(nets, image("gray"), got); nets.done(); } catch (e) { error = e.name === "TapeMismatch" ? e.message : e.stack.split("\n").slice(0, 3).join(" "); }
  calls += nets.calls;
  check("net calls", error ?? [], error ? null : [], { cases: nets.calls + (error ? 1 : 0) });
  for (const d of nets.differences) pixels.diff += d.count;
  for (const t of G("tape")) if (t.group === "hw_latin") pixels.total += t.B * t.H * t.W;

  check("normalizeDark", got.norm, image("gray_norm"));
  if (P.has("orient")) check("turnUpright", got.orient, G("orient"));
  check("upright page", got.upright, image("gray_rot"));
  const boxes = rowsOf(G("boxes")), n = boxes.length, qd = G("quads").data;
  check("boxes", got.boxes, boxes, { cases: n });
  check("quads", got.qmap && [...got.qmap.values()].flat(2), Array.from(qd), { tol: QUAD, cases: n });
  const regs = G("regs").filter((r) => r.cls !== "separator");              // Nets.det leaves that class out; nothing reads it
  check("regions", got.regs, regs, { cases: regs.length });
  if (P.has("vrules")) check("column rules", verticalRules(image("gray_rot")), G("vrules").data);
  check("one line or page", got.strip, G("rec.args").strip_mode);
  const routed = (p) => ({ script: G(p + "script").data, math: G(p + "math").data, hand: G(p + "hand").data, doc: Array.from(G(p + "doc_hm").data), nonText: G(p + "nt").data });
  check("route boxes", got.routeBoxes, rowsOf(G("route_boxes")), { cases: G("route_boxes").dims[0] });
  check("route", got.route && flat(got.route), routed(""), { cases: G("route_boxes").dims[0] });
  if (P.has("linenet.boxes")) {
    check("baselines", got.baselines, G("linenet.lines"), { cases: G("linenet.lines").length });
    check("handwriting boxes", got.hw?.boxes, rowsOf(G("linenet.boxes")), { cases: G("linenet.boxes").dims[0] });
    check("handwriting crops", got.hw && [...got.hw.polys.keys()], G("linenet.poly"));
    for (const i of G("linenet.poly")) {
      const a = got.hw?.polys.get(i), b = image(`linenet.crop${i}`);
      const bad = a && a.w === b.w && a.h === b.h ? b.data.reduce((s, v, j) => s + (v !== a.data[j]), 0) / b.data.length : 1;
      check("handwriting crops", bad, 0, { tol: HAND });
    }
  }
  if (P.has("route2.script")) check("route again", got.route2 && flat(got.route2), routed("route2."), { cases: G("route2.route_boxes").dims[0] });
  check("read boxes", got.readBoxes && [got.f64, got.readBoxes], [G("rec.args").f64, rowsOf(G("rec.boxes"))], { cases: G("rec.boxes").dims[0] });
  check("jobs dropped", got.read?.dropped, G("rec.dropped"));
  check("chunks", got.chunks, G("rec.chunks"), { cases: G("rec.chunks").length });
  for (const s of ["out_main", "out_hw", "out_fb1", "out_fb2"]) {
    const want = G("rec." + s), g = got[s], split = (o) => o?.map((r) => r.slice(0, 3)), conf = (o) => o?.map((r) => r[3]);
    check(s, split(g), split(want), { cases: want.length });
    check(s, conf(g), conf(want), { tol: CONF, cases: 0 });
  }
  check("fallback 1 lines", got.fallback1, G("rec.fallback1"), { cases: G("rec.fallback1").hw.length + G("rec.fallback1").printed.length });
  check("fallback 2 scripts", got.fallback2, G("rec.fallback2"), { cases: G("rec.fallback2").length });
  const embs = got.read && [...got.read.embs].filter(([, e]) => e);
  check("embeddings", embs && [embs.map(([i]) => i), Float32Array.from(embs.flatMap(([, e]) => [...e]))], [G("rec.emb_i"), G("rec.emb").data], { cases: G("rec.emb_i").length });
}

const only = opt("--pages")?.split(","), all = existsSync(join(fx, "pages.json")) ? json(join(fx, "pages.json")) : [], there = listPages(fx);
const pages = there.filter((p) => !only || only.includes(p));
for (const p of pages) {
  const t = performance.now();
  await checkPage(p);
  if (args.includes("--verbose")) console.log(`${p}: ${((performance.now() - t) / 1000).toFixed(1)} s`);
}

let misses = 0;
for (const stage of STAGES) {
  let cases = 0;
  for (const g of Object.keys(GROUPS)) {
    const t = tally.get(`${stage}|${g}`);
    if (!t) continue;
    cases += t.cases;
    if (t.bad.length) misses++;
    console.log(`${t.bad.length ? "MISS" : "PASS"} ${stage}, ${g}: ${t.cases ? `${t.cases} cases` : "nothing found, as in Python"}${t.max ? `, largest difference ${t.max.toExponential(1)}` : ""}${t.bad.length ? `; ${t.bad.length} bad: ${t.bad.slice(0, 5).join("; ")}` : ""}`);
  }
  if (!cases && !only) { misses++; console.log(`MISS ${stage}: no cases`); }
}
const absent = (only ?? all).filter((p) => !there.includes(p));
if (absent.length || !pages.length || (!only && !all.length)) { misses++; console.log(`MISS pages: ${absent.join(", ") || "none listed"} not found`); }
console.log(`${pages.length} pages, ${calls} net calls answered; handwriting net inputs: ${pixels.diff} of ${pixels.total} pixels differ`);
console.log(misses ? `${misses} miss(es)` : "all checks passed");
process.exit(misses ? 1 : 0);
