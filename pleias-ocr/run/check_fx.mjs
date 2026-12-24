// Checks the fixtures themselves: node run/check_fx.mjs FX. Loads every array of every page and of the primitives,
// compares shapes with byte counts, looks for every stage name, and wants each rare path on at least one page.
// Exits 1 on any miss, or when it ran no cases.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INK, byteLength, count, listPages, loadPage, loadPrim, loadVec } from "./fx.mjs";

const fx = process.argv[2];
if (!fx) { console.error("usage: node run/check_fx.mjs FX"); process.exit(1); }
let cases = 0, misses = 0;
const miss = (s) => { misses++; if (misses <= 60) console.log("  MISS " + s); };
const ok = (c, s) => { cases++; if (!c) miss(s); return !!c; };
const guard = (s, f) => { try { return f(); } catch (e) { cases++; miss(`${s}: ${e.message}`); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const STAGES = {
  always: ["gray", "gray_norm", "gray_rot", "tape", "tables", "doc", "markdown", "markdown_furniture", "doc_fp16", "markdown_fp16", "doc_int8", "markdown_int8", "info", "coverage", "ran"],
  orient: ["orient", "votes"], det: ["boxes", "quads", "regs", "zoomed", "dense"],
  route: ["route_boxes", "keep", "geo", "route_batches", "script", "math", "hand", "doc_hm", "nt"],
  linenet: ["linenet.lines", "linenet.used", "linenet.boxes", "linenet.poly"],
  rec: ["rec.args", "rec.boxes", "rec.jobs", "rec.points", "rec.M", "rec.chunks", "rec.cmap", "rec.out_main", "rec.out_hw", "rec.out_fb1", "rec.out_fb2", "rec.hw_calls", "rec.fallback1", "rec.fallback2", "rec.emb_i", "rec.emb", "rec.dropped"],
  math: ["math.lines_before", "math.lines_after", "lines.emb", "lines.has_emb", "math.sel", "math.kept", "math.pre_feats", "math.pre_z", "math.accept", "math.feats", "math.n"],
  layout: ["layout.args", "layout.sort", "layout.f", "layout.ge", "layout.hr", "layout.vr", "layout.order", "layout.grp", "layout.cellg", "layout.cls", "layout.cont", "layout.lines", "layout.doc"],
};
STAGES.route2 = STAGES.route.map((n) => "route2." + n);

// shapes of each net's arrays, from its tape entry, as web/nets.d.ts defines them
const NET = {
  orientPage: (t) => ({ in_x: [512, 512], out: [4] }),
  orientLine: (t) => ({ in_x: [t.B, 32, t.W], in_w: [t.B], out: [t.B] }),
  det: (t) => ({ in_x: [t.H, t.W], seg: [t.H / 2, t.W / 2], dist: [2, t.H / 2, t.W / 2], ...(t.regions ? { reg: [4, t.H / 2, t.W / 2] } : {}) }),
  routeEnc: (t) => ({ in_x: [t.B, 32, t.W], in_w: [t.B], out: [t.B, 128] }),
  routePage: (t) => ({ in_emb: [t.N, 128], in_geo: [t.N, 8], script: [t.N, 5], ink: [t.N], math: [t.N], hw_page: [1] }),
  rec: (t) => ({ in_x: [t.B, 64, t.W], in_w: [t.B], ids: [t.B, t.T], peak: [t.B, t.T], len: [t.B], ink: [t.B, 2], ...(t.group === "base" ? { emb: [t.B, 192] } : {}) }),
  mathEnc: (t) => ({ in_x: [t.B, 96, t.W], in_w: [t.B] }),
  mathStep: (t) => ({ in_tok: [t.B], alive: [t.B], ids: [t.B], prob: [t.B] }),
  rel2: ({ n }) => ({ in_f: [n, 34], in_ge: [n, 192], in_emb: [n, 192], in_has: [n], succ: [n, n + 1], start: [n], same: [n, n], cell: [n, n], row: [n, n], col: [n, n], before: [n, n], cls: [n], cspan: [n], rspan: [n] }),
  linenet: (t) => ({ in_x: [t.H, t.W], out: [t.H / 2, t.W / 2] }),
};

// every array loads, and the arrays fill data.bin: a wrong shape would overlap the next one or leave a hole
function arrays(p, label) {
  ok(new Set(p.names).size === p.names.length, `${label}: a name is used twice`);
  const spans = new Map();
  for (const e of p.index) guard(`${label} ${e.name}`, () => {
    const a = p.get(e.name);
    ok(a.data.length === count(e.shape), `${label} ${e.name}: ${a.data.length} values for shape ${e.shape}`);
    if (a.dtype[0] === "f") ok(a.data.every(Number.isFinite), `${label} ${e.name}: a value is not finite`);
    const n = byteLength(e.dtype, e.shape);
    if (n) { if (spans.has(e.off)) ok(spans.get(e.off) === n, `${label} ${e.name}: shares offset ${e.off} with an array of another size`); spans.set(e.off, n); }
  });
  let end = 0;
  for (const [off, n] of [...spans].sort((a, b) => a[0] - b[0])) { ok(off >= end && off - end < 8, `${label}: bytes ${end}..${off} do not match the shapes`); end = off + n; }
  ok(end === p.bytes, `${label}: shapes cover ${end} of ${p.bytes} bytes`);
}

const total = {}, rots = new Set();
const pages = listPages(fx), want = guard("pages.json", () => JSON.parse(readFileSync(join(fx, "pages.json"), "utf8"))) ?? [];
ok(pages.length > 0 && eq(pages, [...want].sort()), `pages.json lists ${want.length} pages, ${pages.length} found`);
for (const name of pages) guard(name, () => {
  const p = loadPage(join(fx, name)), m = p.meta, before = [cases, misses], dims = (n) => p.index.find((e) => e.name === n)?.shape;
  arrays(p, name);
  for (const [stage, names] of Object.entries(STAGES)) if (stage === "always" || m.ran[stage]) for (const n of names) ok(p.has(n), `${name}: no ${n}`);
  const { w, h } = m.info, r = m.coverage.rot;
  ok(eq(dims("gray"), [h, w]) && eq(dims("gray_norm"), [h, w]) && eq(dims("gray_rot"), r % 180 ? [w, h] : [h, w]), `${name}: page sizes`);
  ok(existsSync(join(fx, name, "page.png")), `${name}: no page.png`);
  const png = readFileSync(join(fx, name, "page.png"));
  ok(png.readUInt32BE(16) === w && png.readUInt32BE(20) === h, `${name}: page.png is not ${w} x ${h}`);
  // tape
  ok(m.tape.length > 0, `${name}: empty tape`);
  m.tape.forEach((t, k) => {
    ok(t.k === k && eq(m["net" + k], t), `${name} net${k}: order`);
    for (const [n, s] of Object.entries(NET[t.name](t))) ok(eq(dims(`net${k}.${n}`), s), `${name} net${k} ${t.name}.${n}: ${dims(`net${k}.${n}`)}, expected ${s}`);
    if (dims(`net${k}.in_w`)) ok(p.get(`net${k}.in_w`).data.every((v) => v > 0 && v <= t.W), `${name} net${k}: a width above W`);
  });
  ok(p.index.filter((e) => /^net\d+\./.test(e.name)).every((e) => +e.name.match(/\d+/)[0] < m.tape.length), `${name}: arrays of a call that is not on the tape`);
  const calls = (n) => m.tape.filter((t) => t.name === n).length;
  ok(!m.ran.linenet === !calls("linenet") && !m.ran.layout === !calls("rel2") && calls("mathStep") >= calls("mathEnc"), `${name}: stages and tape disagree`);
  // stages
  if (m.ran.det) ok(eq(dims("quads"), [dims("boxes")[0], 4, 2]), `${name}: boxes and quads`);
  if (m.dense) ok(p.has("vrules"), `${name}: dense without vrules`);
  if (m.ran.route) { const n = dims("route_boxes")[0]; ok(eq(dims("script"), [n, 4]) && eq(dims("nt"), [n]) && eq(dims("geo"), [m.keep.length, 8]), `${name}: route shapes`); }
  if (m.ran.linenet) for (const i of m["linenet.poly"]) ok(dims(`linenet.crop${i}`)?.[0] === 64, `${name}: linenet.crop${i}`);
  if (m.ran.rec) {
    const jobs = m["rec.jobs"];
    ok(eq(dims("rec.points"), [jobs.length, 8]) && eq(dims("rec.M"), [jobs.length, 9]), `${name}: rec jobs`);
    jobs.forEach((j, k) => ok(j.W === null ? !p.has(`rec.crop${k}`) : eq(dims(`rec.crop${k}`), [64, j.W]), `${name}: rec.crop${k}`));
    ok(m["rec.chunks"].flatMap((c) => c.jobs).length === jobs.filter((j) => j.W !== null).length, `${name}: chunks do not hold every job once`);
    m["rec.hw_calls"].forEach((c, n) => { for (let j = 0; j < c.n; j++) ok(dims(`rec.hw${n}.crop${j}`)?.[0] === 64, `${name}: rec.hw${n}.crop${j}`); });
    ok(eq(dims("rec.emb"), [m["rec.emb_i"].length, 192]), `${name}: rec.emb`);
    // the tape against the stage: each chunk is one call per script group, conf is the mean peak, the better job of a box wins
    const recs = m.tape.filter((t) => t.name === "rec"), best = new Map();
    for (const c of m["rec.chunks"]) {
      const row = new Map();
      for (const [g, group] of ["base", "cjk", "rtl", "world"].entries()) {
        const sel = c.jobs.filter((_, j) => c.groups[j] === g);
        if (!sel.length) continue;
        const t = recs.shift();
        if (!ok(t?.group === group && t.B === sel.length && t.W === c.W, `${name}: a chunk and its ${group} call differ`)) return;
        const peak = p.get(`net${t.k}.peak`).data, len = p.get(`net${t.k}.len`).data;
        sel.forEach((j, b) => { let s = 0; for (let i = 0; i < len[b]; i++) s += peak[b * t.T + i]; row.set(j, len[b] ? s / len[b] : 0); });
      }
      for (const j of c.jobs) { const i = jobs[j].i; if (!best.has(i) || row.get(j) > best.get(i)) best.set(i, row.get(j)); }
    }
    ok(eq([...best.keys()], m["rec.out_main"].map((o) => o[0])) && m["rec.out_main"].every((o) => Math.abs(o[3] - best.get(o[0])) < 1e-5), `${name}: rec.out_main does not follow from the tape`);
  }
  if (m.ran.math) {
    ok(eq(dims("math.pre_feats"), [m["math.sel"].length, 21]) && eq(dims("math.feats"), [m["math.accept"].length, 21]), `${name}: math features`);
    ok(!m["math.kept"].length === !p.has("math.read0"), `${name}: math reads`);
    for (let n = 0; p.has(`math.read${n}`); n++) for (let j = 0; j < m[`math.read${n}`].n; j++) ok(dims(`math.read${n}.crop${j}`)?.[0] === 96, `${name}: math.read${n}.crop${j}`);
    // likewise for the decoder: conf is the mean token probability before the end token
    const conf = [];
    for (const e of m.tape.filter((t) => t.name === "mathEnc")) {
      const steps = m.tape.filter((t) => t.name === "mathStep" && t.state === e.state).map((t) => ({ t, ids: p.get(`net${t.k}.ids`).data, prob: p.get(`net${t.k}.prob`).data, alive: p.get(`net${t.k}.alive`).data }));
      ok(steps.every((s, i) => s.t.step === i && s.t.B === e.B), `${name}: steps of math state ${e.state}`);
      for (let b = 0; b < e.B; b++) {
        const pr = steps.filter((s) => s.alive[b]).flatMap((s, i) => (i === 0 && s.t.force ? [1] : s.ids[b] === 2 ? [] : [s.prob[b]]));
        conf.push(pr.length ? pr.reduce((x, y) => x + y, 0) / pr.length : 0);
      }
    }
    const got = []; for (let n = 0; p.has(`math.read${n}`); n++) got.push(...m[`math.read${n}`].out.map((o) => o[1]));
    conf.sort((a, b) => a - b); got.sort((a, b) => a - b);
    ok(conf.length === got.length && conf.every((v, i) => Math.abs(v - got[i]) < 1e-5), `${name}: math confidences do not follow from the tape`);
  }
  if (m.ran.layout) {
    const n = m["layout.order"].length, up = dims("gray_rot");
    ok(eq(dims("layout.f"), [n, 34]) && eq(dims("layout.ge"), [n, 192]) && eq(dims("layout.hr"), up) && eq(dims("layout.vr"), up), `${name}: layout shapes`);
    ok(eq([...m["layout.order"]].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i)) && m["layout.grp"].length === n && m["layout.cellg"].length === n, `${name}: layout order`);
  }
  for (const t of m.tables) ok(t.args.idx.length === t.args.lines.length && t.result.cells.length > 0, `${name}: a table`);
  ok(typeof m.markdown === "string" && Array.isArray(m.doc.elements), `${name}: output`);
  for (const [k, v] of Object.entries(m.coverage)) total[k] = (total[k] ?? 0) + (v ? 1 : 0);
  rots.add(r);
  console.log(`${name.padEnd(14)} ${String(p.index.length).padStart(5)} arrays ${String(m.tape.length).padStart(4)} net calls ${(p.bytes / 1e6).toFixed(1).padStart(6)} MB  ${cases - before[0]} checks, ${misses - before[1]} missed`);
});
for (const k of ["strip", "dim", "landscape", "zoom", "dense", "col rules", "vertical", "rec_cjk", "rec_rtl", "rec_world", "rec_hw_latin", "linenet", "mathEnc", "math cont", "tables", "fallback 1", "fallback 1 hw", "fallback 2", "turn undone", "linenet <2 lines"])
  ok(total[k] > 0, `no page takes the path "${k}"`);
for (const r of [0, 90, 180, 270]) ok(rots.has(r), `no page is turned by ${r}`);

guard("prim", () => {
  const b = [cases, misses], p = loadPrim(fx), m = p.meta, dims = (n) => p.index.find((e) => e.name === n)?.shape;
  arrays(p, "prim");
  const lut = p.get("ink.lut").data;
  ok(lut.every((v, i) => Object.is(v, Math.fround(1 - Math.fround(i / 255))) && Object.is(v, INK[i])), "prim: ink8 does not expand to NumPy's float32 values");
  const n = dims("persp.M")?.[0];
  ok(n > 0 && eq(dims("persp.src"), [n, 4, 2]) && eq(dims("persp.dst"), [n, 4, 2]) && eq(dims("persp.inv"), [n, 9]), "prim: persp");
  const list = { warp: (c, i) => eq(dims(`warp${i}.out`), [c.dh, c.dw]) && c.case < n, adapt: (c, i) => eq(dims(`adapt${i}.out`), dims(c.src)), open: (c, i) => eq(dims(`open${i}.out`), dims(c.src)),
    mask: (c, i) => ["in", "close", "dilate", "lab"].every((k) => eq(dims(`mask${i}.${k}`), [c.h, c.w])) && eq(dims(`mask${i}.stats`), [c.n, 5]),
    poly: (c, i) => eq(dims(`poly${i}.mask`), [c.h, c.w]) && dims(`poly${i}.points`)?.[1] === 2, pct: (c, i) => p.has(`pct${i}.u8`) && c.u8.length === m["pct.q"].length && c.f32.length === m["pct.q"].length };
  for (const [k, f] of Object.entries(list)) { ok(m[k + ".cases"]?.length > 0, `prim: no ${k} cases`); m[k + ".cases"]?.forEach((c, i) => ok(f(c, i), `prim: ${k}${i}`)); }
  for (const v of [255, "replicate"]) ok(m["warp.cases"].some((c) => c.border === v), `prim: no warp with border ${v}`);
  for (const v of [12, 15]) ok(m["adapt.cases"].some((c) => c.C === v), `prim: no adaptiveInv at C=${v}`);
  for (const v of [0, 1]) ok(m["open.cases"].some((c) => c.L % 2 === v), `prim: openLine parity ${v}`);
  for (const [rows, cols] of [["text.chars", "text.char_cols"], ["text.strs", "text.str_cols"]]) { ok(m[rows]?.length > 0, `prim: no ${rows}`); m[rows]?.forEach((r, i) => ok(r.length === m[cols].length, `prim: ${rows}[${i}]`)); }
  ok(m["text.pairs"]?.length >= 500, "prim: fewer than 500 string pairs");
  m["text.pairs"]?.forEach((q, i) => ok(q.ratio >= 0 && q.ratio <= 1 && Array.isArray(q.opcodes), `prim: pair ${i}`));
  console.log(`${"prim".padEnd(14)} ${String(p.index.length).padStart(5)} arrays                ${(p.bytes / 1e6).toFixed(1).padStart(6)} MB  ${cases - b[0]} checks, ${misses - b[1]} missed`);
});
guard("prim/vec", () => {
  const b = [cases, misses], v = loadVec(fx);
  ok(v.cases.length > 0, "prim/vec: no resize cases");
  for (const n of v.names) guard("prim/vec " + n, () => ok(v.get(n).data.length > 0, `prim/vec ${n}: empty`));
  for (const c of v.cases) guard(`prim/vec case ${c.src}`, () => ok(eq(v.get(c.src).dims, [c.sh, c.sw]) && eq(v.get(c.out).dims, [c.dh, c.dw]), `prim/vec ${c.src}: sizes`));
  console.log(`${"prim/vec".padEnd(14)} ${String(v.names.length).padStart(5)} arrays, ${v.cases.length} resize cases      ${cases - b[0]} checks, ${misses - b[1]} missed`);
});
console.log(`${pages.length} pages, ${cases} checks, ${misses} missed`);
process.exit(misses || !cases ? 1 : 0);
