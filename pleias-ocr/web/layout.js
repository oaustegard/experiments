// The layout stage of pleias_ocr/layout.py (PLAN.md 4.9): 34 features and a text embedding per line, the relation
// net, reading order, element and cell groups, formulas continued across lines, tables, and the document JSON
// (upstream's key names). Sums follow NumPy's pairwise order in the array's own float type.
import { pyRound, adaptiveInv, openLine, histogram, percentileHist, percentileF32, median } from "./imgproc.js";
import { cropLine, mathCrop } from "./crops.js";
import { chars, strip, crc32, isDigit, isUpper } from "./pytext.js";
import { build } from "./tablefmt.js";

const f32 = Math.fround, same = (x) => x;
const CLASSES = [
  "paragraph", "header", "heading", "title", "footer", "page_number", "field_label", "field_value",
  "table_cell", "table_header", "handwritten_note", "label", "other", "checkbox_label", "checkbox_box",
  "field_pair", "marginalia", "footnote", "caption", "catch_word", "signature_mark", "drop_capital",
  "advert", "noise", "equation",
];
const KEPT_TYPES = new Set(["title", "heading", "header", "footer", "page_number", "handwritten_note", "label", "other",
  "footnote", "caption", "marginalia", "equation"]);                               // every other class is a paragraph
const REGIONS = new Set(["image", "signature", "barcode", "qr_code"]);
const NB = 4096, MAXL = 2048, NF = 34, SEP = "\x1f";
const INK = Float32Array.from({ length: 256 }, (_, v) => 1 - f32(v / 255));
const range = (n) => Array.from({ length: n }, (_, i) => i);

// np.add.reduce over a[o .. o+n): pairwise, blocks of 128 with 8 accumulators. rd rounds to the array's type
function npSum(a, o, n, rd) {
  if (n < 8) { let s = 0; for (let i = 0; i < n; i++) s = rd(s + a[o + i]); return s; }
  if (n > 128) {
    let h = n >> 1;
    h -= h % 8;
    return rd(npSum(a, o, h, rd) + npSum(a, o + h, n - h, rd));
  }
  let r0 = a[o], r1 = a[o + 1], r2 = a[o + 2], r3 = a[o + 3], r4 = a[o + 4], r5 = a[o + 5], r6 = a[o + 6], r7 = a[o + 7], i = 8;
  for (; i < n - (n % 8); i += 8) {
    r0 = rd(r0 + a[o + i]); r1 = rd(r1 + a[o + i + 1]); r2 = rd(r2 + a[o + i + 2]); r3 = rd(r3 + a[o + i + 3]);
    r4 = rd(r4 + a[o + i + 4]); r5 = rd(r5 + a[o + i + 5]); r6 = rd(r6 + a[o + i + 6]); r7 = rd(r7 + a[o + i + 7]);
  }
  let s = rd(rd(rd(r0 + r1) + rd(r2 + r3)) + rd(rd(r4 + r5) + rd(r6 + r7)));
  for (; i < n; i++) s = rd(s + a[o + i]);
  return s;
}
// ndarray.mean() of float32 as NumPy 2.2.6 (the reference) computes it: in blocks of its 8192-value buffer, pairwise
// inside each. NumPy 2.5 sums the whole array pairwise and differs in the last bit
function meanF32(a, o, n) {
  let s = 0;
  for (let i = 0; i < n; i += 8192) s = f32(s + npSum(a, o + i, Math.min(8192, n - i), f32));
  return f32(s / n);
}

export function ruleMaps(gray) {
  const { w, h } = gray, b = adaptiveInv(gray, 15);
  return { hr: { w, h, data: openLine(b, w, h, Math.max(25, Math.floor(w / 40)), false) },
           vr: { w, h, data: openLine(b, w, h, Math.max(25, Math.floor(h / 40)), true) } };
}

// -> {F: 18 numbers per line, G: gemb rows per line}
export function baseFeats(lines, W, H) {
  const mh = median(lines.map((l) => l.bbox[3] - l.bbox[1])), F = [], G = [];
  for (const { bbox: [x0, y0, x1, y1], text } of lines) {
    const t = strip(text.replaceAll(SEP, " ")), c = chars(t), n = Math.max(1, c.length), last = c.at(-1) ?? "";
    const share = (pred) => c.reduce((s, ch) => s + (pred(ch) ? 1 : 0), 0) / n;
    F.push([
      x0 / W, y0 / H, x1 / W, y1 / H, (x0 + x1) / 2 / W, (y0 + y1) / 2 / H,
      Math.log(Math.max(1, y1 - y0) / mh), Math.log(Math.max(1, x1 - x0) / Math.max(1, y1 - y0)) / 4,
      (x1 - x0) / W, (y1 - y0) / H * 10, Math.log(n) / 5,
      share(isDigit), +/^[-•·*–—▪◦●□☐]/u.test(t),
      +(last === "-"), +".!?".includes(last), +isUpper(c[0] ?? ""),          // an empty text counts as ending in .!?
      +(last === ":"), share(isUpper),
    ]);
    const s = chars(`^${t.toLowerCase()}$`);
    G.push(range(Math.min(64, Math.max(1, s.length - 2))).map((i) => crc32(s.slice(i, i + 3).join("")) % NB));
  }
  return { F, G };
}

// Share of the line's width (height) under a horizontal (vertical) rule, just outside each side at two distances
export function ruleFeats(lines, { hr, vr }) {
  const { w: W, h: H } = hr;
  const covered = (m, x0, y0, x1, y1, cols) => {
    if (x1 <= x0 || y1 <= y0) return 0;
    let n = 0;
    if (cols) { for (let x = x0; x < x1; x++) for (let y = y0; y < y1; y++) if (m.data[y * W + x]) { n++; break; } }
    else for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (m.data[y * W + x]) { n++; break; }
    return n / (cols ? x1 - x0 : y1 - y0);
  };
  return lines.map((l) => {
    let [x0, y0, x1, y1] = l.bbox.map(Math.trunc);
    x0 = Math.max(0, Math.min(W - 1, x0)); x1 = Math.max(1, Math.min(W, x1));
    y0 = Math.max(0, Math.min(H - 1, y0)); y1 = Math.max(1, Math.min(H, y1));
    return [0.8, 2].flatMap((k) => {
      const d = Math.trunc(k * Math.max(2, y1 - y0));
      return [covered(hr, x0, Math.max(0, y0 - d), x1, y0, true), covered(hr, x0, y1, x1, Math.min(H, y1 + d), true),
              covered(vr, Math.max(0, x0 - d), y0, x0, y1, false), covered(vr, x1, y0, Math.min(W, x1 + d), y1, false)];
    });
  });
}

// crops: null, or a Map from a line object to the 64 px crop the recognizer made of its BOX (not of its quad)
export function visFeats(gray, lines, crops, f64) {
  return lines.map((l) => {
    const c = crops?.get(l) ?? cropLine(gray, { box: l.bbox }, { H: 64, maxW: 512, f64 });
    if (!c || c.w > 512) return new Array(8).fill(0);
    const { w, h } = c, n = w * h, hist = histogram(c.data), [lo, med, hi] = [2, 50, 98].map((q) => percentileHist(hist, n, q));
    const dark = hi - med > 2 * (med - lo) + 8;
    if (dark) hist.reverse();
    const ink = new Float32Array(n), strong = new Float32Array(n), top = new Float32Array(w), rows = new Float32Array(h);
    let nStrong = 0;
    for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const v = ink[i] = INK[dark ? 255 - c.data[i] : c.data[i]];
      if (v > 0.25) strong[nStrong++] = v;
      if (v > top[x]) top[x] = v;
    }
    for (let y = 0; y < h; y++) rows[y] = meanF32(ink, y * w, w);
    const total = npSum(rows, 0, h, f32);
    let extent = 0;
    if (total > 1e-4) {
      let lo = 0, hi = 0, run = 0;                     // np.searchsorted of the cumulative share
      for (const r of rows) { run = f32(run + r); const p = f32(run / total); if (p < 0.05) lo++; if (p < 0.95) hi++; }
      extent = (hi - lo) / 64;
    }
    const h3 = Math.max(1, Math.floor(h / 3));
    return [+dark, meanF32(ink, 0, n), (percentileHist(hist, n, 98) - percentileHist(hist, n, 2)) / 255, percentileF32(ink, 90),
      nStrong ? meanF32(strong, 0, nStrong) : 0, extent,
      f32(meanF32(ink, 0, h3 * w) - meanF32(ink, 2 * h3 * w, (h - 2 * h3) * w)), top.reduce((s, v) => s + (v > f32(0.2) ? 1 : 0), 0) / w];
  });
}

function logSoftmax(a, o, n) {
  let m = -Infinity;
  for (let i = 0; i < n; i++) m = Math.max(m, a[o + i]);
  const y = Float64Array.from({ length: n }, (_, i) => a[o + i] - m), s = Math.log(npSum(y.map(Math.exp), 0, n, same));
  return y.map((v) => v - s);
}

// Reading order: the next line maximises its successor (or fresh start) likelihood, minus a log penalty for the
// lines still unread that `before` puts ahead of it. succ is n x (n+1), before n x n
export function logHinge(succ, start, before, n) {
  if (n <= 1) return range(n);
  const viol = (i, j) => (i === j ? 0 : Math.max(0, -before[i * n + j]));
  const rem = new Float64Array(n), row = new Float64Array(n), used = new Uint8Array(n), order = [];
  for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) row[j] = viol(i, j); rem[i] = npSum(row, 0, n, same); }
  const lStart = logSoftmax(start, 0, n);
  const best = (score) => {
    let at = 0, top = -Infinity;
    for (let j = 0; j < n; j++) { const s = used[j] ? -1e18 : score(j) - Math.log1p(Math.max(0, rem[j])); if (s > top) { top = s; at = j; } }
    return at;
  };
  let cur = best((j) => lStart[j]);
  for (;;) {
    order.push(cur);
    used[cur] = 1;
    if (order.length === n) return order;
    for (let i = 0; i < n; i++) rem[i] -= viol(i, cur);
    const l = logSoftmax(succ, cur * (n + 1), n + 1);
    cur = best((j) => Math.max(l[j], l[n] + lStart[j]));
  }
}

// Union-find over the pairs whose mean `same` logit is positive -> each line's root
export function groups(sameLogit, n) {
  const p = range(n);
  const find = (i) => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; };
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++)
    if (f32(0.5 * f32(sameLogit[i * n + j] + sameLogit[j * n + i])) > 0) { const b = find(j); p[find(i)] = b; }
  return range(n).map(find);
}

// Each line, in cmp's order, joins the group with the highest mean probability above .5, or opens one -> Map line -> group
export function strictGroups(prob, n, idx, cmp) {
  const gs = [], out = new Map();
  for (const i of idx.slice().sort(cmp)) {
    let best = 0.5, at = -1;
    gs.forEach((g, k) => {
      let s = 0, c = 0;                                // sum() of Python 3.12+, compensated
      for (const j of g) {
        const x = prob[i * n + j], t = s + x;
        c += s >= x ? (s - t) + x : (x - t) + s;
        s = t;
      }
      const m = (s + c) / g.length;
      if (m > best) { best = m; at = k; }
    });
    if (at < 0) at = gs.push([]) - 1;
    gs[at].push(i);
  }
  gs.forEach((g, k) => g.forEach((i) => out.set(i, k)));
  return out;
}

const sigmoid = (x) => Float32Array.from(x, (v) => f32(1 / f32(1 + f32(Math.exp(-Math.min(40, Math.max(-40, v)))))));

// cell groups: the least of the symmetric cell, row and column probabilities
function cellProb(cell, row, col, n) {
  const out = new Float32Array(n * n), mean = (p, i, j) => f32(0.5 * f32(p[i * n + j] + p[j * n + i]));
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++)
    out[i * n + j] = out[j * n + i] = Math.min(mean(cell, i, j), mean(row, i, j), mean(col, i, j));
  return out;
}

const union = (bs) => [0, 1, 2, 3].map((k) => bs.map((b) => b[k]).reduce((a, b) => (k < 2 ? Math.min(a, b) : Math.max(a, b))));
const push = (map, k, v) => { if (map.has(k)) map.get(k).push(v); else map.set(k, [v]); };

// Formulas left open at a line's end: the next math line of the same element is read again as a continuation, up to
// three lines deep. Edits text and flCont in place
async function continueMath(gray, lines, order, grp, cls, math, hops) {
  const seqs = new Map();
  for (const i of order) if (cls[i] !== "table_cell" && cls[i] !== "table_header") push(seqs, grp[i], i);
  const open = (l) => ((l.flCont ? 1 : 0) + (l.text.match(/\$\$|\$/g) ?? []).length) % 2 === 1;
  for (let hop = 0; hop < 3; hop++) {
    const todo = [...seqs.values()].flatMap((sq) => sq.slice(1).filter((c, k) => {
      const l = lines[c], prev = lines[sq[k]];
      return l.src === "fl" && prev.src === "fl" && open(prev) && !l.flCont;
    }));
    if (!todo.length) return;
    hops.push(todo);
    const read = await math.readCrops(todo.map((i) => mathCrop(gray, lines[i].quad)), true);
    todo.forEach((i, k) => { lines[i].text = read[k][0]; lines[i].flCont = true; });
  }
}

// lines, regs -> {doc, order, lines}: order indexes the returned lines, which are the given objects, sorted.
//   gemb Float32Array(4096*192), cfg the manifest's defaults, math a MathReader or null, hwPage: keep the lines' `ho`
//   order, crops: see visFeats, f64: the boxes are np.float64 in Python (they come from the detector).
//   trace: an object that receives the intermediate results, for run/check_layout.mjs
export async function assemble(nets, gray, lines, regs, { gemb, cfg, math = null, hwPage = false, crops = null, f64 = false, trace = {} }) {
  const { w: W, h: H } = gray, px = (x) => pyRound(x * 1000 / W), py = (y) => pyRound(y * 1000 / H);
  const g1000 = (b) => [px(b[0]), py(b[1]), px(b[2]), py(b[3])];
  const elements = [];
  let truncated = 0, noise = 0, order = [];
  if (lines.length) {
    const band = lines.map((l) => pyRound((l.bbox[1] + l.bbox[3]) / 2 / 8));
    const sort = range(lines.length).sort((a, b) => band[a] - band[b] || lines[a].bbox[0] - lines[b].bbox[0]);
    truncated = Math.max(0, sort.length - MAXL);
    lines = sort.slice(0, MAXL).map((i) => lines[i]);
    const n = lines.length, dim = cfg.rel_emb_dim ?? 192, { F, G } = baseFeats(lines, W, H), maps = ruleMaps(gray);
    const R = ruleFeats(lines, maps), V = visFeats(gray, lines, crops, f64);
    const f = new Float32Array(n * NF), gd = gemb.length / NB, ge = new Float32Array(n * gd), emb = new Float32Array(n * dim), has = new Float32Array(n);
    lines.forEach((l, i) => {
      f.set([...F[i], ...R[i], ...V[i]], i * NF);
      for (let k = 0; k < gd; k++) {
        let s = 0;
        for (const r of G[i]) s = f32(s + gemb[r * gd + k]);
        ge[i * gd + k] = s / G[i].length;
      }
      if (l.emb?.length === dim) { emb.set(l.emb, i * dim); has[i] = 1; }
    });
    Object.assign(trace, { sort, f, ge, maps, cont: [], tables: [] });
    const rel = await nets.rel2(f, ge, emb, has, n);

    const cls = Array.from(rel.cls, (c) => CLASSES[c]), box = (i) => lines[i].bbox;
    const byY = (a, b) => box(a)[1] - box(b)[1] || box(a)[0] - box(b)[0], byX = (a, b) => box(a)[0] - box(b)[0] || box(a)[1] - box(b)[1];
    order = hwPage && lines.every((l) => l.ho !== undefined) ? range(n).sort((a, b) => lines[a].ho - lines[b].ho)
      : logHinge(rel.succ, rel.start, rel.before, n);
    const grp = groups(rel.same, n), rowp = sigmoid(rel.row), colp = sigmoid(rel.col);
    const cellMap = strictGroups(cellProb(sigmoid(rel.cell), rowp, colp, n), n, range(n), byY);
    Object.assign(trace, { cls: rel.cls, order, grp, cellg: range(n).map((i) => cellMap.get(i)) });
    if (math && (cfg.fl_cont ?? true)) await continueMath(gray, lines, order, grp, cls, math, trace.cont);

    const by = new Map(), txt = (ii) => ii.map((i) => lines[i].text).join("\n");
    for (const i of order) { if (cls[i] === "noise") noise++; else push(by, grp[i], i); }
    for (const idx of by.values()) {
      const votes = new Map();
      for (const i of idx) votes.set(cls[i], (votes.get(cls[i]) ?? 0) + 1);
      const name = [...votes].reduce((a, b) => (b[1] > a[1] ? b : a))[0];          // on a tie, the class seen first
      const nHand = idx.filter((i) => lines[i].hw).length;
      const e = { id: `e${elements.length}`, bbox: g1000(union(idx.map(box))), ink: nHand === idx.length ? "handwritten" : nHand ? "mixed" : "printed" };
      if (name === "field_label" || name === "field_value") {
        const lab = idx.filter((i) => cls[i] === "field_label"), val = idx.filter((i) => cls[i] !== "field_label");
        Object.assign(e, { type: "field", label: txt(lab), value: txt(val), text: lab.length ? `${txt(lab)}: ${txt(val)}` : txt(val) });
        if (val.length) e.value_bbox = g1000(union(val.map(box)));
      } else if (name === "table_cell" || name === "table_header") {
        const pick = (fn) => new Map(idx.map((i) => [i, fn(i)])), spans = (a) => ((cfg.rel_spans ?? true) ? pick((i) => a[i]) : null);
        const t = build(pick((i) => ({ bbox: box(i), text: lines[i].text })), idx, strictGroups(rowp, n, idx, byY), strictGroups(colp, n, idx, byX),
          pick((i) => cellMap.get(i)), (i) => cls[i] === "table_header", maps.hr, spans(rel.cspan), spans(rel.rspan));
        trace.tables.push(t);
        const lid = new Map(idx.map((i, k) => [i, k]));
        Object.assign(e, {
          type: "table", text: txt(idx),
          cells: t.cells.map((c) => ({
            row: c.row, col: c.col, row_span: c.row_span, col_span: c.col_span, text: c.text, lines: c.lines.filter((i) => lid.has(i)).map((i) => lid.get(i)),
            bbox: c.bbox_px ? g1000(c.bbox_px) : null, is_header: c.is_header, empty: c.empty,
          })),
          n_rows: t.n_rows, n_cols: t.n_cols, header_rows: t.header_rows, has_header_row: t.header_rows > 0, grid_ok: t.grid_ok,
        });
      } else {
        Object.assign(e, {
          type: KEPT_TYPES.has(name) ? name : "paragraph", text: txt(idx),
          lines: idx.map((i) => {
            const l = lines[i];
            return { bbox: g1000(l.bbox), quad: l.quad.map(([x, y]) => [px(x), py(y)]), text: l.text, src: l.src ?? "rec", ...(l.flCont ? { cont: true } : {}) };
          }),
        });
      }
      elements.push(e);
    }
  }

  const extra = (regs ?? []).filter((r) => REGIONS.has(r.cls)).map((r, k) => ({
    id: `r${k}`, type: r.cls, bbox: g1000(r.bbox), text: "", ink: r.cls === "signature" ? "handwritten" : "printed" }));
  for (const x of extra.sort((a, b) => a.bbox[1] - b.bbox[1] || a.bbox[0] - b.bbox[0])) {
    const at = elements.findIndex((e) => e.bbox[1] > x.bbox[1] + 5);
    elements.splice(at < 0 ? elements.length : at, 0, x);
  }
  for (const e of elements) for (const k of ["text", "label", "value"]) if (typeof e[k] === "string") e[k] = e[k].replaceAll(SEP, " ");
  return { doc: { page: { width: 1000, height: 1000, audit: { rel2_noise_dropped: noise, truncated_maxl: truncated } }, elements }, order, lines };
}
