// Image primitive and crop checks against the Python reference fixtures (PLAN.md 4.1, 4.2).
// Usage: node run/check_img.mjs FX. One line per function: cases, differing pixels, largest difference.
// Exits 1 on any case over its tolerance, and when a function named in 4.1 or 4.2 is missing or ran no case.
import { join } from "node:path";
import { INK, listPages, loadPage, loadPrim, loadVec } from "./fx.mjs";
import * as Img from "../web/imgproc.js";
import * as Crops from "../web/crops.js";

// what PLAN.md 4.1 and 4.2 name, and the result lines that cover each
const NEEDS = {
  imgproc: { pyRound: ["pyRound"], img: ["img"], rot90: ["rot90"], resize: ["resize area", "resize linear", "resize cubic"],
    perspective: ["perspective"], invert3: ["invert3"], warpPerspective: ["warpPerspective replicate", "warpPerspective 255"],
    adaptiveInv: ["adaptiveInv"], openLine: ["openLine"], closeEllipse15: ["closeEllipse15"], dilate3x5: ["dilate3x5"],
    components: ["components"], histogram: ["histogram"], percentileHist: ["percentileHist"], percentileF32: ["percentileF32"],
    median: ["median"], fillPolygon: ["fillPolygon"] },
  crops: { letterbox: ["letterbox"], cropLine: ["cropLine box f64", "cropLine box f32", "cropLine quad"], cropBox32: ["cropBox32"],
    routeCrop: ["routeCrop"], mathCrop: ["mathCrop"], tightenStrip: ["tightenStrip"], stripCrop: ["stripCrop"], hwPrep: ["hwPrep"],
    packImgs: ["packImgs"], packInk: ["packInk"] },
};
// a missing function gives an empty result, so its cases count as misses and the other checks still run
const orEmpty = (mod) => new Proxy(mod, { get: (m, k) => m[k] ?? (() => ({ data: [], x: [], n: 0, stats: [], lab: [], length: 0 })) });
const I = orEmpty({ ...Img }), C = orEmpty({ ...Crops });

const fx = process.argv[2];
if (!fx) { console.error("usage: node run/check_img.mjs FX"); process.exit(1); }

// tolerance: max share of pixels allowed to differ, per status column
const TOL = { exact: 0, cubic: 0.0002, polygon: 0.0001 };
const results = [];
function score(name, tol, pairs) {
  let cases = 0, diff = 0, total = 0, max = 0, bad = [];
  for (const { id, a, b } of pairs) {
    cases++;
    let n = 0;
    if (a.length !== b.length) { bad.push(`${id}: length ${a.length} vs ${b.length}`); continue; }
    for (let i = 0; i < b.length; i++) {
      const d = Math.abs(a[i] - b[i]);
      if (d) { n++; if (d > max) max = d; }
    }
    diff += n; total += b.length;
    if (n / b.length > tol) bad.push(`${id}: ${n} of ${b.length} differ`);
  }
  const share = total ? diff / total : 0;
  const ok = cases > 0 && bad.length === 0 && share <= tol;
  results.push({ name, cases, diff, share, max, ok, bad });
}

// resize: vectors in prim/vec
{
  const V = loadVec(fx);
  const pairs = { area: [], linear: [], cubic: [] };
  for (const c of V.cases) {
    if (!["area", "linear", "cubic"].includes(c.kind)) continue;
    const s = V.get(c.src), o = V.get(c.out);
    const got = I.resize({ w: c.sw, h: c.sh, data: s.data }, c.dw, c.dh, c.kind, c.fx);
    pairs[c.kind].push({ id: `case ${c.src}`, a: got.data, b: o.data });
  }
  score("resize area", TOL.exact, pairs.area);
  score("resize linear", TOL.exact, pairs.linear);
  score("resize cubic", TOL.cubic, pairs.cubic);
}

// primitives: fixtures in prim/ (prims.py)
{
  const P = loadPrim(fx), M = P.meta;
  const bitsOf = (a) => Array.from(a, (v) => (v ? 1 : 0));
  const src = { page: P.get("src.page"), scan: P.get("src.scan") };
  const asImg = (t) => ({ w: t.dims[1], h: t.dims[0], data: t.data });
  // adaptive threshold: src.page / src.scan at C
  const ad = [];
  M["adapt.cases"].forEach((c, i) => {
    const got = I.adaptiveInv(asImg(src[c.src.split(".")[1]]), c.C);
    ad.push({ id: `adapt ${i}`, a: got, b: P.get(`adapt${i}.out`).data });
  });
  score("adaptiveInv", TOL.exact, ad);
  // opening with a line; input is the adaptive output named by the case
  const op = [];
  M["open.cases"].forEach((c, i) => {
    const input = P.get(c.src);
    const got = I.openLine(input.data, input.dims[1], input.dims[0], c.L, c.vertical);
    op.push({ id: `open ${i}`, a: got, b: P.get(`open${i}.out`).data });
  });
  score("openLine", TOL.exact, op);
  // components, closing, dilation on the small masks
  const cc = [], cl = [], dl = [];
  M["mask.cases"].forEach((c, i) => {
    const m = P.get(`mask${i}.in`), w = m.dims[1], h = m.dims[0];
    const r = I.components(m.data, w, h);
    cc.push({ id: `mask ${i} stats`, a: [r.n + 1, ...r.stats], b: [c.n, ...P.get(`mask${i}.stats`).data] });
    cc.push({ id: `mask ${i} labels`, a: r.lab, b: P.get(`mask${i}.lab`).data });
    cl.push({ id: `mask ${i}`, a: I.closeEllipse15(m.data, w, h), b: P.get(`mask${i}.close`).data });
    dl.push({ id: `mask ${i}`, a: I.dilate3x5(m.data, w, h), b: P.get(`mask${i}.dilate`).data });
  });
  score("components", TOL.exact, cc);
  score("closeEllipse15", TOL.exact, cl);
  score("dilate3x5", TOL.exact, dl);
  // percentiles: histogram on u8, sorted float32 otherwise; expected values are JSON floats
  const pc = [], pf = [], hs = [], md = [];
  M["pct.cases"].forEach((c, i) => {
    const u = P.get(`pct${i}.u8`), f = P.get(`pct${i}.f32`), q = M["pct.q"];
    const h = I.histogram(u.data), n = u.data.length;
    hs.push({ id: `pct ${i}`, a: h, b: Array.from({ length: 256 }, (_, g) => u.data.filter((v) => v === g).length) });
    pc.push({ id: `pct ${i} u8`, a: q.map((qq) => I.percentileHist(h, n, qq)), b: c.u8 });
    pf.push({ id: `pct ${i} f32`, a: q.map((qq) => I.percentileF32(f.data, qq)), b: c.f32 });
    // the median is the 50th percentile; in float32 the two round alike only when there is one middle value
    const k = q.indexOf(50);
    md.push({ id: `pct ${i} u8`, a: [I.median(u.data)], b: [c.u8[k]] });
    if (f.data.length % 2) md.push({ id: `pct ${i} f32`, a: [I.median(f.data)], b: [c.f32[k]] });
  });
  md.push({ id: "even f32", a: [I.median(Float32Array.of(4, 1, 3, 2))], b: [2.5] });
  score("percentileHist", TOL.exact, pc);
  score("percentileF32", TOL.exact, pf);
  score("histogram", TOL.exact, hs);
  score("median", TOL.exact, md);
  // perspective and its inverse: exact bits
  const T = (n) => P.get(n).data, ps = T("persp.src"), pd = T("persp.dst"), pm = T("persp.M"), pi = T("persp.inv");
  const pts = (a, t) => [0, 1, 2, 3].map((k) => [a[t * 8 + k * 2], a[t * 8 + k * 2 + 1]]);
  const pe = [], iv = [];
  for (let t = 0; t < pm.length / 9; t++) {
    const m = pm.subarray(t * 9, t * 9 + 9);
    pe.push({ id: `persp ${t}`, a: I.perspective(pts(ps, t), pts(pd, t)), b: m });
    iv.push({ id: `inverse ${t}`, a: I.invert3(m), b: pi.subarray(t * 9, t * 9 + 9) });
  }
  score("perspective", TOL.exact, pe);
  score("invert3", TOL.exact, iv);
  const wp = { replicate: [], 255: [] };
  M["warp.cases"].forEach((c, i) => {
    const got = I.warpPerspective(asImg(P.get(c.src)), pm.subarray(c.case * 9, c.case * 9 + 9), c.dw, c.dh, c.border);
    wp[c.border].push({ id: `warp ${i}`, a: got.data, b: T(`warp${i}.out`) });
  });
  for (const b in wp) score(`warpPerspective ${b}`, TOL.exact, wp[b]);
  const po = [];
  M["poly.cases"].forEach((c, i) => {
    const xy = T(`poly${i}.points`), p = Array.from({ length: xy.length / 2 }, (_, k) => [xy[2 * k], xy[2 * k + 1]]);
    po.push({ id: `poly ${i}`, a: I.fillPolygon(p, c.w, c.h), b: T(`poly${i}.mask`) });
  });
  score("fillPolygon", TOL.polygon, po);
  // Python's round(): values checked against its documented half-to-even rule
  const R = [[0.5, 0], [1.5, 2], [2.5, 2], [3.5, 4], [-0.5, 0], [-1.5, -2], [-2.5, -2], [0.49999999999999994, 0], [2.5000000000000004, 3], [7, 7], [-3.2, -3], [1e6 + 0.5, 1e6]];
  score("pyRound", TOL.exact, R.map(([v, r]) => ({ id: `round ${v}`, a: [I.pyRound(v)], b: [r] })));
  const im = I.img(3, 2);
  score("img", TOL.exact, [{ id: "img", a: [im.w, im.h, ...(im.data ?? [])], b: [3, 2, 0, 0, 0, 0, 0, 0] }]);
}

// pages: every crop the reference recorded, and every net input made of crops
const GROUPS = ["base", "cjk", "rtl", "world"];
// det.decode_boxes, for the line-orientation crops: the fixtures do not hold these boxes
function voteBoxes(seg, d, w, h, s) {
  const m = Uint8Array.from(seg, (v) => (v > 0 ? 1 : 0)), { n, lab, stats } = I.components(m, w, h), out = [];
  for (let i = 1; i <= n; i++) {
    const [x, y, cw, ch, area] = stats.subarray(5 * i, 5 * i + 5);
    if (area < 3) continue;
    let top = 0, bot = 0;
    for (let yy = y; yy < y + ch; yy++)
      for (let p = yy * w + x; p < yy * w + x + cw; p++)
        if (lab[p] === i) { top += yy + 0.5 - d[p]; bot += yy + 0.5 + d[w * h + p]; }
    top /= area; bot /= area;
    const lh = Math.max(1, bot - top);
    out.push([(x - 0.15 * lh) * 2 / s, top * 2 / s, (x + cw + 0.15 * lh) * 2 / s, bot * 2 / s]);
  }
  return out.filter((b) => b[2] - b[0] > 3 * (b[3] - b[1]) && b[3] - b[1] >= 6)
    .sort((a, b) => (b[2] - b[0]) - (a[2] - a[0])).slice(0, 30);
}
// what line_flip_vote does to a crop before the net: contrast stretch, then the middle 384 columns
function voteCrop(gray, box) {
  let c = C.cropBox32(gray, box);
  if (!c || c.w < 12) return null;
  const h = I.histogram(c.data), lo = I.percentileHist(h, c.data.length, 5), hi = I.percentileHist(h, c.data.length, 95);
  if (hi - lo >= 15 && hi < 220) {
    const g = 245 / Math.max(hi - lo, 1);
    c = { w: c.w, h: 32, data: c.data.map((v) => Math.trunc(Math.min(255, Math.max(0, (v - lo) * g)))) };
  }
  if (c.w <= 384) return c;
  const x0 = (c.w - 384) >> 1, o = I.img(384, 32);
  for (let y = 0; y < 32; y++) o.data.set(c.data.subarray(y * c.w + x0, y * c.w + x0 + 384), y * 384);
  return o;
}

const G = {}, add = (name, id, a, b) => (G[name] ??= []).push({ id, a, b });
const pages = listPages(fx);
let skipped = 0;
for (const name of pages) {
  const P = loadPage(join(fx, name)), m = P.meta, T = (n) => P.get(n).data;
  const page = (n) => { const t = P.get(n); return { w: t.dims[1], h: t.dims[0], data: t.data }; };
  const norm = page("gray_norm"), gray = page("gray_rot"), tape = m.tape;
  const row4 = (n) => { const d = T(n); return Array.from({ length: d.length / 4 }, (_, i) => Array.from(d.subarray(i * 4, i * 4 + 4))); };
  const batch = (label, id, got, t) => {
    const x = P.get(`net${t.k}.in_x`);
    add(label, id, [got.B, got.W], [t.B, t.W]);
    add(label, id, got.widths ?? [], T(`net${t.k}.in_w`));
    add(label, id, got.x, x.data);
  };
  // rotations
  const pk = m.orient?.pk, k0 = m.orient && (pk === 1 || pk === 3) && m.orient.pp >= 0.9 ? pk : 0;
  if (m.orient) {
    const r = I.rot90(norm, m.orient.rot_k);
    add("rot90", name, [r.w, r.h], [gray.w, gray.h]);
    add("rot90", name, r.data, gray.data);
  }
  // detector inputs: each vote runs det once or twice on its own turn of the page, then the detector on the upright page
  const dets = tape.filter((t) => t.name === "det"), votes = m.votes ?? [], src = [];
  votes.forEach((v, i) => { const g = i ? norm : I.rot90(norm, k0); for (let j = 0; j <= +v.zoomed; j++) src.push(g); });
  const last = votes.map((v, i) => votes.slice(0, i + 1).reduce((a, u) => a + 1 + u.zoomed, 0) - 1);
  const scale = dets.map((t, i) => {
    const r = C.letterbox(src[i] ?? gray, t.H, t.W);
    add("letterbox", `${name} det ${i}`, r.x, T(`net${t.k}.in_x`));
    return r.s;
  });
  // line-orientation crops
  let lines = tape.filter((t) => t.name === "orientLine");
  votes.forEach((v, i) => {
    const t = dets[last[i]], seg = P.get(`net${t.k}.seg`);
    const cs = voteBoxes(seg.data, T(`net${t.k}.dist`), seg.dims[1], seg.dims[0], scale[last[i]]).map((b) => voteCrop(src[last[i]], b)).filter(Boolean);
    add("cropBox32", `${name} vote ${i} count`, [cs.length], [v.nl]);
    if (cs.length) batch("cropBox32", `${name} vote ${i}`, C.packImgs(cs, 16, 16), lines.shift());
  });
  if (lines.length) add("cropBox32", `${name} calls left over`, [lines.length], [0]);
  // router crops, one batch per call
  const enc = tape.filter((t) => t.name === "routeEnc");
  for (const p of ["", "route2."]) {
    if (!m[p + "keep"]) continue;
    const boxes = row4(p + "route_boxes"), crops = m[p + "keep"].map((i) => C.routeCrop(gray, boxes[i]));
    for (const idx of m[p + "route_batches"]) {
      const t = enc.shift(), sel = idx.map((i) => crops[i]), got = C.packInk(sel), x = T(`net${t.k}.in_x`), w = T(`net${t.k}.in_w`);
      batch("packInk", `${name} ${p}route`, got, t);
      sel.forEach((c, b) => {
        add("routeCrop", `${name} ${p}width`, [c.w], [w[b]]);
        const ref = new Float32Array(32 * w[b]);
        for (let y = 0; y < 32; y++) ref.set(x.subarray((b * 32 + y) * t.W, (b * 32 + y) * t.W + w[b]), y * w[b]);
        add("routeCrop", `${name} ${p}line ${idx[b]}`, c.x, ref);
      });
    }
  }
  if (enc.length) add("packInk", `${name} calls left over`, [enc.length], [0]);
  // recognizer crops
  if (m["rec.jobs"]) {
    const jobs = m["rec.jobs"], pt = T("rec.points"), f64 = m["rec.args"].f64, boxes = row4("rec.boxes"), strip = m["rec.args"].strip_mode;
    const ref = jobs.map((j, k) => (j.W === null ? null : page(`rec.crop${k}`)));
    jobs.forEach((j, k) => {
      const p = Array.from(pt.subarray(k * 8, k * 8 + 8)), quad = [0, 2, 4, 6].map((i) => [p[i], p[i + 1]]);
      const got = C.cropLine(gray, j.kind === "quad" ? { quad } : { box: p.slice(0, 4) }, { f64 });
      const label = j.kind === "quad" ? "cropLine quad" : `cropLine box ${f64 ? "f64" : "f32"}`, id = `${name} job ${k}`;
      add(label, id, [got ? got.w : -1], [j.W ?? -1]);
      if (got && ref[k]) add(label, id, got.data, ref[k].data);
    });
    // batches of the main loop: rows of a chunk go to their own group's net at the chunk's width
    const recs = tape.filter((t) => t.name === "rec");
    m["rec.chunks"].forEach((c, n) => {
      const all = C.packImgs(c.jobs.map((k) => ref[k]), 4), size = 64 * all.W;
      add("packImgs", `${name} chunk ${n} W`, [all.W], [c.W]);
      GROUPS.forEach((g, gi) => {
        const sel = c.groups.flatMap((v, i) => (v === gi ? [i] : []));
        if (!sel.length) return;
        const x = new Float32Array(sel.length * size);
        sel.forEach((i, b) => x.set(all.x.subarray(i * size, (i + 1) * size), b * size));
        batch("packImgs", `${name} chunk ${n} ${g}`, { x, B: sel.length, W: all.W, widths: sel.map((i) => all.widths[i]) }, recs.shift());
      });
    });
    // handwriting crops: which lines went to each call follows rec.read_page; polygon crops are hw.js's work
    const cmap = new Map(m["rec.cmap"]), groupOf = new Map(m["rec.chunks"].flatMap((c) => c.jobs.map((k, i) => [jobs[k].i, c.groups[i]])));
    const pre = m["route2.keep"] ? "route2." : "", nt = T(pre + "nt");
    const dropNt = !strip && !pre && m["rec.args"].script === "auto", hand = T(pre + "hand").filter((_, i) => !(dropNt && nt[i]));
    const whole = () => C.hwPrep(boxes.length ? C.stripCrop(gray, boxes[0]) : gray);
    const seen = new Set();
    m["rec.hw_calls"].forEach((c, n) => {
      const main = c.phase === "main" || c.phase === "hw";
      const poly = main && !seen.has("fb") && m["rec.args"].hw_page && c.group === "base" && m["linenet.poly"].length > 0;
      if (poly) { skipped += c.n; return; }
      const fb1 = seen.has(c.group) || !main || (m["rec.fallback1"].hw.length > 0 && n === m["rec.hw_calls"].length - 1);
      seen.add(c.group);
      let ids;
      if (fb1) ids = m["rec.fallback1"].hw.filter((i) => (strip && i === 0) || cmap.has(i));
      else if (strip) ids = [0];
      else ids = [...cmap.keys()].filter((i) => GROUPS[groupOf.get(i)] === c.group && (m["rec.args"].hw_page || hand[i] >= 0.5))
        .sort((a, b) => boxes[a][1] - boxes[b][1] || boxes[a][0] - boxes[b][0] || a - b);
      add("hwPrep", `${name} call ${n} count`, [ids.length], [c.n]);
      ids.slice(0, c.n).forEach((i, j) => {
        const got = strip && i === 0 ? whole() : C.hwPrep(ref[cmap.get(i)]), want = page(`rec.hw${n}.crop${j}`);
        for (const label of strip && i === 0 ? ["hwPrep", "stripCrop"] : ["hwPrep"]) {
          add(label, `${name} call ${n} line ${i} width`, [got.w], [want.w]);
          add(label, `${name} call ${n} line ${i}`, got.data, want.data);
        }
      });
    });
    if (strip) {
      add("tightenStrip", `${name} page`, C.tightenStrip(gray, [0, 0, gray.w, gray.h]), boxes[0]);
      add("tightenStrip", `${name} route`, C.tightenStrip(gray, boxes[0]), row4("route_boxes")[0]);
    }
  }
  // math crops: the kept lines, then the continuations of each hop
  const reads = [];
  if (m["math.kept"]?.length) reads.push(m["math.kept"].map((i) => m["math.lines_before"][i]));
  for (const hop of m["layout.cont"] ?? []) reads.push(hop.map((i) => m["layout.lines"][i]));
  let n = 0;
  for (const ls of reads) {
    add("mathCrop", `${name} read ${n} count`, [ls.length], [m[`math.read${n}`]?.n ?? -1]);
    ls.forEach((l, j) => {
      const got = C.mathCrop(gray, l.quad), want = page(`math.read${n}.crop${j}`);
      add("mathCrop width", `${name} read ${n} line ${j}`, [got.w, got.h], [want.w, want.h]);
      add("mathCrop", `${name} read ${n} line ${j}`, got.data, want.data);
    });
    n++;
  }
  if (P.has(`math.read${n}`)) add("mathCrop", `${name} reads left over`, [1], [0]);
}
for (const k in G) score(k, k === "mathCrop" ? TOL.cubic : TOL.exact, G[k]);

let misses = 0;
for (const r of results) {
  if (!r.ok) misses++;
  console.log(`${r.ok ? "PASS" : "MISS"} ${r.name}: cases ${r.cases}, differing ${r.diff} (${(r.share * 100).toFixed(4)}%), largest ${r.max}${r.bad.length ? ` [${r.bad.length} bad] ` + r.bad.slice(0, 3).join("; ") : ""}`);
}
for (const [file, mod] of [["imgproc", Img], ["crops", Crops]])
  for (const [fn, lines] of Object.entries(NEEDS[file])) {
    const none = lines.filter((l) => !results.find((r) => r.name === l)?.cases);
    if (typeof mod[fn] === "function" && !none.length) continue;
    misses++;
    console.log(`MISS ${file}.${fn}: ${typeof mod[fn] === "function" ? "no case ran for " + none.join(", ") : "not exported"}`);
  }
console.log(`${pages.length} pages; ${skipped} handwriting crops cut along a polygon are left to check_read.mjs`);

// time for one full page, median of 5 runs
{
  const P = loadPrim(fx), t = P.get("src.page"), p = { w: t.dims[1], h: t.dims[0], data: t.data };
  const bin = I.adaptiveInv(p, 15), s = Math.min(1024 / p.h, 768 / p.w);
  const time = (f) => { const r = []; for (let i = 0; i < 5; i++) { const a = performance.now(); f(); r.push(performance.now() - a); } return r.sort((a, b) => a - b)[2].toFixed(1); };
  const T = {
    "resize area": () => I.resize(p, Math.trunc(p.w * s), Math.trunc(p.h * s), "area"), letterbox: () => C.letterbox(p, 1024, 768),
    adaptiveInv: () => I.adaptiveInv(p, 15), "openLine across": () => I.openLine(bin, p.w, p.h, 36, false), "openLine down": () => I.openLine(bin, p.w, p.h, 50, true),
    components: () => I.components(bin, p.w, p.h), closeEllipse15: () => I.closeEllipse15(bin, p.w, p.h), dilate3x5: () => I.dilate3x5(bin, p.w, p.h),
  };
  console.log(`ms for a ${p.w}x${p.h} page: ` + Object.entries(T).map(([k, f]) => `${k} ${time(f)}`).join(", "));
}
console.log(misses ? `${misses} miss(es)` : "all checks passed");
process.exit(misses ? 1 : 0);
