// Table structure for Indra Tiny: indra-ocr 1.3.1's table_rel.py (tsr_split.onnx separator maps and
// tsr_rel.onnx word relations -> HTML) and table_verify.py (the logistic false-table check), in JS.
// Boxes are [x0, y0, x1, y1] arrays; the page is an 8-bit grayscale {w, h, data}.

import { cluster, median, blockPart, clsArgmax, splitBlocks, TABLE } from "./layout.js";
import { img, pyRound, resize } from "./imgproc.js";
import { htmlEscape, pySplit, pyStrip } from "./text.js";
import { isAlpha, isDigit, isLatinName, isPunct, isSymbol, isUpper } from "./uprops.js";

const N_FEAT_BASE = 33, N_SPLIT = 8;
const SAME_CELL = 0, SAME_ROW = 1, SAME_COL = 2, TAG_HEAD = 0, TAG_OUT = 1;
const f32 = Math.fround;
const chars = (s) => Array.from(s);

// ------------------------------------------------------------------ words and features

// lines: [[box, tokens]], tokens [token, x, ...] -> [{box, text, line, pos, n}]
export function wordsOf(lines, isSpace, decode) {
  const out = [];
  lines.forEach(([box, toks], li) => {
    const h = Math.max(1.0, box[3] - box[1]);
    const words = [];
    let cur = [];
    for (const tk of toks) {
      if (isSpace(tk[0])) { if (cur.length) { words.push(cur); cur = []; } }
      else cur.push(tk);
    }
    if (cur.length) words.push(cur);
    const ws = [];
    for (const w of words) {
      const xs = w.map((t) => t[1]);
      const text = pyStrip(decode(w));
      if (!text) continue;
      let x0 = Math.max(box[0], Math.min(...xs) - 0.35 * h), x1 = Math.min(box[2], Math.max(...xs) + 0.35 * h);
      if (x1 <= x0) { x0 = Math.min(...xs) - 0.3 * h; x1 = Math.max(...xs) + 0.3 * h; }
      ws.push({ box: [x0, box[1], x1, box[3]], text, line: li });
    }
    ws.forEach((w, k) => { w.pos = k; w.n = ws.length; });
    out.push(...ws);
  });
  return out;
}

function textFeatures(t) {
  const cs = chars(t || " ");
  const s = [0, 0, 0, 0, 0];
  let wide = 0;
  for (const c of cs) {
    if (isDigit(c)) s[0]++;
    if (isAlpha(c)) s[1]++;
    if (isUpper(c)) s[2]++;
    if (isPunct(c)) s[3]++;
    if (isSymbol(c)) s[4]++;
    if (c.codePointAt(0) > 0x2e7f) wide = 1;
  }
  const n = Math.max(chars(t).length, 1);
  return [...s.map((v) => v / n), wide];
}

// [n x n] row-major 0/1 ink of the page region [ox, ox + rw) x [oy, oy + rh) and its integral image
function inkRegion(gray, ox, oy, ex, ey, thresh = 128) {
  const rw = ex - ox, rh = ey - oy;
  const ink = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) ink[y * rw + x] = gray.data[(y + oy) * gray.w + x + ox] < thresh ? 1 : 0;
  const ii = new Int32Array((rw + 1) * (rh + 1));
  for (let y = 0; y < rh; y++) {
    let row = 0;
    for (let x = 0; x < rw; x++) { row += ink[y * rw + x]; ii[(y + 1) * (rw + 1) + x + 1] = ii[y * (rw + 1) + x + 1] + row; }
  }
  return { ink, ii, rw, rh };
}

// table_rel._rule: the horizontal ink rule in rows [y0, y1) under 70% of [x0, x1): [left, right] page px, or null
function rule(R, ox, oy, x0, x1, y0, y1) {
  const { ink, rw, rh } = R;
  const r0 = Math.max(Math.trunc(y0) - oy, 0), r1 = Math.min(Math.ceil(y1) - oy, rh);
  const c0 = Math.max(Math.trunc(x0) - ox, 0), c1 = Math.min(Math.ceil(x1) - ox, rw);
  if (r1 <= r0 || c1 - c0 < 2) return null;
  let j = 0, best = -1;
  for (let r = r0; r < r1; r++) {
    let s = 0;
    for (let c = c0; c < c1; c++) s += ink[r * rw + c];
    const m = s / (c1 - c0);
    if (m > best) { best = m; j = r - r0; }
  }
  if (best < 0.7) return null;
  const ra = Math.max(r0 + j - 1, 0), rb = Math.min(r0 + j + 2, rh);
  const row = new Uint8Array(rw);
  for (let r = ra; r < rb; r++) for (let c = 0; c < rw; c++) row[c] |= ink[r * rw + c];
  const mid = (c0 + c1) >> 1;
  if (!row[mid]) return null;
  let a = 0, b = rw;
  for (let c = mid - 1; c >= 0; c--) if (!row[c]) { a = c + 1; break; }
  for (let c = mid + 1; c < rw; c++) if (!row[c]) { b = c; break; }
  return [a + ox, b + ox];
}

// table_rel.word_features: [n, 33] for the words of a table at bbox on the page
export function wordFeatures(words, gray, bbox) {
  const n = words.length, F = N_FEAT_BASE;
  const f = new Float32Array(n * F);
  if (!n) return f;
  const x0 = words.map((w) => f32(w.box[0])), y0 = words.map((w) => f32(w.box[1]));
  const x1 = words.map((w) => f32(w.box[2])), y1 = words.map((w) => f32(w.box[3]));
  const hs = words.map((_, i) => Math.max(f32(y1[i] - y0[i]), 1.0));
  const hm = median(words.map((_, i) => f32(y1[i] - y0[i])));
  const [tx0, ty0, tx1, ty1] = bbox;
  const tw = Math.max(tx1 - tx0, 1.0), th = Math.max(ty1 - ty0, 1.0);
  words.forEach((w, i) => {
    const o = i * F, t = w.text;
    f[o] = (x0[i] - tx0) / tw; f[o + 1] = (y0[i] - ty0) / th; f[o + 2] = (x1[i] - tx0) / tw; f[o + 3] = (y1[i] - ty0) / th;
    f[o + 4] = (x0[i] - tx0) / hm / 50.0; f[o + 5] = (y0[i] - ty0) / hm / 50.0;
    f[o + 6] = (x1[i] - x0[i]) / hm / 20.0; f[o + 7] = hs[i] / hm;
    f[o + 8] = Math.log1p(chars(t).length) / 4.0;
    f[o + 14] = t.length && isDigit(chars(t)[0]) ? 1 : 0;
    f[o + 15] = t.endsWith(":") ? 1 : 0;
    f[o + 16] = w.pos / Math.max(w.n - 1, 1);
    f[o + 17] = w.pos === 0 ? 1 : 0;
    f[o + 18] = w.pos === w.n - 1 ? 1 : 0;
    const tf = textFeatures(t);
    for (let k = 0; k < 5; k++) f[o + 9 + k] = tf[k];
    f[o + 25] = tf[5];
  });
  const byLine = new Map();
  words.forEach((w, i) => { if (!byLine.has(w.line)) byLine.set(w.line, []); byLine.get(w.line).push(i); });
  for (const line of byLine.values())
    line.forEach((i, k) => {
      const h = hs[i];
      f[i * F + 19] = k > 0 ? Math.min((x0[i] - x1[line[k - 1]]) / h, 10.0) / 10.0 : 1.0;
      f[i * F + 20] = k + 1 < line.length ? Math.min((x0[line[k + 1]] - x1[i]) / h, 10.0) / 10.0 : 1.0;
    });
  const m = Math.max(...hs);
  const ox = Math.max(Math.trunc(tx0 - m), 0), oy = Math.max(Math.trunc(ty0 - m), 0);
  const ex = Math.min(Math.ceil(tx1 + m), gray.w), ey = Math.min(Math.ceil(ty1 + m), gray.h);
  if (ex > ox && ey > oy) {
    const R = inkRegion(gray, ox, oy, ex, ey);
    const { ii, rw, rh } = R;
    const cl = (v, hi) => Math.min(Math.max(v, 0), hi);
    const strip = (a0, b0, a1, b1) => {
      const c0 = cl(Math.floor(a0 - ox), rw), r0 = cl(Math.floor(b0 - oy), rh);
      const c1 = cl(Math.ceil(a1 - ox), rw), r1 = cl(Math.ceil(b1 - oy), rh);
      const area = (c1 - c0) * (r1 - r0);
      const W1 = rw + 1;
      const tot = ii[r1 * W1 + c1] - ii[r0 * W1 + c1] - ii[r1 * W1 + c0] + ii[r0 * W1 + c0];
      return area > 0 ? tot / Math.max(area, 1) : 0.0;
    };
    for (let i = 0; i < n; i++) {
      const h = hs[i], o = i * F;
      f[o + 21] = strip(x0[i], f32(y0[i] - f32(0.45 * h)), x1[i], f32(y0[i] - f32(0.1 * h)));
      f[o + 22] = strip(x0[i], f32(y1[i] + f32(0.1 * h)), x1[i], f32(y1[i] + f32(0.45 * h)));
      f[o + 23] = strip(f32(x0[i] - f32(0.5 * h)), y0[i], f32(x0[i] - f32(0.1 * h)), y1[i]);
      f[o + 24] = strip(f32(x1[i] + f32(0.1 * h)), y0[i], f32(x1[i] + f32(0.5 * h)), y1[i]);
      f[o + 32] = 1.0;
      const bands = [[f32(y1[i] + f32(0.05 * h)), f32(y1[i] + f32(0.8 * h))], [f32(y0[i] - f32(0.8 * h)), f32(y0[i] - f32(0.05 * h))]];
      bands.forEach(([lo, hi], k) => {
        const r = rule(R, ox, oy, x0[i], x1[i], lo, hi);
        if (!r) return;
        f[o + 26 + 3 * k] = 1.0;
        f[o + 27 + 3 * k] = Math.min((x0[i] - r[0]) / tw, 1.0);
        f[o + 28 + 3 * k] = Math.min((r[1] - x1[i]) / tw, 1.0);
      });
    }
  }
  return f;
}

// ------------------------------------------------------------------ tsr_split separator maps

const SPLIT_TEXT_PX = 12.0, SPLIT_MAX_SIDE = 1024, SPLIT_PAD_TO = 32, SPLIT_STRIDE = 2;

// run(x Float32Array, h, w) -> logits {dims [1, 3, h/2, w/2], data}; returns {prob: [3 maps], h, w, s, ox, oy} or null
export async function splitMaps(run, gray, bbox, lineH) {
  const m = 1.5 * lineH;
  const x0 = Math.max(Math.trunc(bbox[0] - m), 0), y0 = Math.max(Math.trunc(bbox[1] - m), 0);
  const x1 = Math.min(Math.ceil(bbox[2] + m), gray.w), y1 = Math.min(Math.ceil(bbox[3] + m), gray.h);
  const cw = x1 - x0, ch = y1 - y0;
  if (cw <= 0 || ch <= 0) return null;
  let s = SPLIT_TEXT_PX / Math.max(lineH, 1.0);
  if (Math.max(ch, cw) * s > SPLIT_MAX_SIDE) s = SPLIT_MAX_SIDE / Math.max(ch, cw);
  const nh = Math.max(1, pyRound(ch * s)), nw = Math.max(1, pyRound(cw * s));
  if (Math.min(nh, nw) < 16) return null;
  const crop = img(cw, ch);
  for (let y = 0; y < ch; y++) crop.data.set(gray.data.subarray((y + y0) * gray.w + x0, (y + y0) * gray.w + x1), y * cw);
  const small = resize(crop, nw, nh, s < 1 ? "area" : "linear");
  const ph = Math.ceil(nh / SPLIT_PAD_TO) * SPLIT_PAD_TO, pw = Math.ceil(nw / SPLIT_PAD_TO) * SPLIT_PAD_TO;
  const x = new Float32Array(ph * pw);
  for (let y = 0; y < nh; y++) for (let xx = 0; xx < nw; xx++) x[y * pw + xx] = f32(1 - f32(small.data[y * nw + xx] / 255));
  const lg = await run(x, ph, pw);
  const [, , lh, lw] = lg.dims;
  const vh = Math.ceil(nh / SPLIT_STRIDE), vw = Math.ceil(nw / SPLIT_STRIDE);
  const prob = [0, 1, 2].map((c) => {
    const p = new Float32Array(vh * vw);
    for (let y = 0; y < vh; y++) for (let xx = 0; xx < vw; xx++) p[y * vw + xx] = 1 / (1 + Math.exp(-lg.data[(c * lh + y) * lw + xx]));
    return p;
  });
  return { prob, h: vh, w: vw, s: s / SPLIT_STRIDE, ox: x0, oy: y0 };
}

const transpose = (P, h, w) => { const t = new Float32Array(h * w); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = P[y * w + x]; return t; };

// table_rel._band: per word, the highest mean of P [h, w] over columns [lo, hi) on 8 rows spread over [a, b]
function band(P, h, w, a, b, lo, hi, k = 8) {
  const cs = new Float32Array(h * (w + 1));
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s = f32(s + P[y * w + x]); cs[y * (w + 1) + x + 1] = s; } }
  return a.map((_, i) => {
    const c0 = Math.min(Math.max(Math.floor(lo[i]), 0), w);
    let c1 = Math.min(Math.max(Math.ceil(hi[i]), 0), w);
    c1 = Math.max(c1, Math.min(c0 + 1, w));
    let best = -Infinity;
    for (let q = 0; q < k; q++) {
      const t = f32((q + 0.5) / k);
      const r = Math.floor(f32(a[i] + f32(f32(b[i] - a[i]) * t)));
      const ok = r >= 0 && r < h && c1 > c0;
      const rc = Math.min(Math.max(r, 0), h - 1);
      const v = ok ? f32(cs[rc * (w + 1) + c1] - cs[rc * (w + 1) + c0]) / Math.max(c1 - c0, 1) : 0.0;
      if (v > best) best = v;
    }
    return best;
  });
}

// table_rel.split_features: [n, 8]
export function splitFeatures(boxes, maps) {
  const n = boxes.length;
  const f = new Float32Array(n * N_SPLIT);
  if (!maps || !n) return f;
  const { prob: [pr, pc, phd], h, w, s, ox, oy } = maps;
  const pcT = transpose(pc, h, w);
  const x0 = boxes.map((b) => f32(f32(b[0] - ox) * s)), x1 = boxes.map((b) => f32(f32(b[2] - ox) * s));
  const y0 = boxes.map((b) => f32(f32(b[1] - oy) * s)), y1 = boxes.map((b) => f32(f32(b[3] - oy) * s));
  const hh = boxes.map((_, i) => Math.max(f32(y1[i] - y0[i]), 1.0));
  const lin = (v, c, q) => v.map((x, i) => f32(x + f32(c * hh[i]) * q));
  const cols = [
    band(pr, h, w, lin(y1, -0.1, 1), lin(y1, 0.8, 1), x0, x1),
    band(pr, h, w, lin(y0, -0.8, 1), lin(y0, 0.1, 1), x0, x1),
    band(pcT, w, h, lin(x0, -2.0, 1), lin(x0, 0.1, 1), y0, y1),
    band(pcT, w, h, lin(x1, -0.1, 1), lin(x1, 2.0, 1), y0, y1),
    band(pr, h, w, lin(y0, 0.3, 1), lin(y1, -0.3, 1), x0, x1),
    band(pcT, w, h, lin(x0, 0.2, 1), lin(x1, -0.2, 1), y0, y1),
    band(phd, h, w, y0, y1, x0, x1),
  ];
  for (let i = 0; i < n; i++) { for (let k = 0; k < 7; k++) f[i * N_SPLIT + k] = cols[k][i]; f[i * N_SPLIT + 7] = 1.0; }
  return f;
}

export function normBoxes(boxes) {
  const n = boxes.length, out = new Float32Array(n * 4);
  if (!n) return out;
  const hm = Math.max(median(boxes.map((b) => f32(b[3] - b[1]))), 1.0);
  const ox = Math.min(...boxes.map((b) => f32(b[0]))), oy = Math.min(...boxes.map((b) => f32(b[1])));
  boxes.forEach((b, i) => { [ox, oy, ox, oy].forEach((o, k) => { out[i * 4 + k] = f32(f32(b[k]) - o) / hm; }); });
  return out;
}

// ------------------------------------------------------------------ word ids

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(bytes) { let c = 0xffffffff; for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const enc = new TextEncoder();

// table_rel.word_ids: hashed ids in [1, nVocab) of lower-case NFKC words, digits as 0; 0 for a non-Latin letter
export function wordIds(texts, nVocab) {
  return Float64Array.from(texts, (t) => {
    const s = t.normalize("NFKC").toLowerCase().replace(/\p{Nd}/gu, "0");
    if (chars(s).some((c) => isAlpha(c) && !isLatinName(c))) return 0;
    return (crc32(enc.encode(s)) % (nVocab - 1)) + 1;
  });
}

// ------------------------------------------------------------------ decode

// table_rel._cluster_sparse: average linkage on each connected component of the positive pairs
function clusterSparse(L, n) {
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++)
      if (L[i * n + j] > 0) { const a = find(i), b = find(j); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); }
  const comps = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(i); }
  const out = [];
  for (const r of [...comps.keys()].sort((a, b) => a - b)) {
    const members = comps.get(r);
    if (members.length <= 2) { out.push(members); continue; }
    const m = members.length, sub = new Float32Array(m * m);
    for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) sub[i * m + j] = L[members[i] * n + members[j]];
    for (const g of cluster(sub, m)) out.push(g.map((k) => members[k]));
  }
  return out;
}

// table_rel._mean_logit: [g x g] mean logit between groups (L is [n x n] at stride n), diagonal 0
function meanLogit(L, n, groups) {
  const g = groups.length, out = new Float32Array(g * g);
  for (let p = 0; p < g; p++)
    for (let q = 0; q < g; q++) {
      if (p === q) continue;
      let s = 0;
      for (const i of groups[p]) for (const j of groups[q]) s += L[i * n + j];
      out[p * g + q] = s / (groups[p].length * groups[q].length);
    }
  return out;
}

// pair: Float32Array [3, n, n]; tags [n, 2]; boxes [[x0, y0, x1, y1]]
export function decode(pair, tags, boxes, colSpans = "geo", texts = null) {
  const n = boxes.length;
  if (!n) return null;
  const P = (k) => pair.subarray(k * n * n, (k + 1) * n * n);
  const outside = [], keep = [];
  for (let i = 0; i < n; i++) (tags[i * 2 + TAG_OUT] > 0 ? outside : keep).push(i);
  if (keep.length < 2) return null;
  const kk = keep.length, sc = new Float32Array(kk * kk), PC = P(SAME_CELL);
  for (let i = 0; i < kk; i++) for (let j = 0; j < kk; j++) sc[i * kk + j] = PC[keep[i] * n + keep[j]];
  const cells = clusterSparse(sc, kk).map((c) => c.map((k) => keep[k]));
  const m = cells.length;
  const cb = cells.map((c) => [Math.min(...c.map((i) => boxes[i][0])), Math.min(...c.map((i) => boxes[i][1])), Math.max(...c.map((i) => boxes[i][2])), Math.max(...c.map((i) => boxes[i][3]))].map(f32));
  const byMedian = (groups, a, b) => groups.map((g) => [median(g.map((c) => f32(f32(cb[c][a] + cb[c][b]) / 2))), g]).sort((x, y) => x[0] - y[0]).map((p) => p[1]);
  const mlRow = meanLogit(P(SAME_ROW), n, cells), mlCol = meanLogit(P(SAME_COL), n, cells);
  const rows = byMedian(clusterSparse(mlRow, m), 1, 3);
  const cols = byMedian(clusterSparse(mlCol, m), 0, 2);
  const rband = rows.map((g) => [median(g.map((c) => cb[c][1])), median(g.map((c) => cb[c][3]))]);
  const cband = cols.map((g) => [median(g.map((c) => cb[c][0])), median(g.map((c) => cb[c][2]))]);
  const rowOf = new Map(), colOf = new Map();
  rows.forEach((g, r) => g.forEach((c) => rowOf.set(c, r)));
  cols.forEach((g, k) => g.forEach((c) => colOf.set(c, k)));
  const span = (lo, hi, bands, own) => {
    const s = new Set([own]);
    bands.forEach(([a, b], k) => { if (Math.min(hi, b) - Math.max(lo, a) > 0.5 * (b - a)) s.add(k); });
    const v = [...s].sort((a, b) => a - b);
    return [v[0], v.at(-1)];
  };
  const positive = (ml, groups) => cells.map((_, c) => groups.map((g) => { let s = 0; for (const q of g) s += ml[c * m + q]; return s / g.length > 0; }));
  const pc = colSpans === "rel" || colSpans === "rel2" ? positive(mlCol, cols) : null;
  const pr = colSpans === "rel2" ? positive(mlRow, rows) : null;
  const relSpan = (c, own, Pm) => {
    const pos = Pm[c].slice();
    pos[own] = true;
    let lo = own, hi = own;
    while (lo > 0 && pos[lo - 1]) lo--;
    while (hi + 1 < pos.length && pos[hi + 1]) hi++;
    return [lo, hi];
  };
  const out = [];
  for (let c = 0; c < m; c++) {
    const [r0, r1] = colSpans === "rel2" ? relSpan(c, rowOf.get(c), pr) : span(cb[c][1], cb[c][3], rband, rowOf.get(c));
    const [c0, c1] = pc ? relSpan(c, colOf.get(c), pc) : span(cb[c][0], cb[c][2], cband, colOf.get(c));
    out.push([r0, r1, c0, c1, cells[c]]);
  }
  const head = new Float64Array(rows.length);
  for (const [r0, , , , ws] of out) {
    const mean = ws.reduce((s, i) => s + tags[i * 2 + TAG_HEAD], 0) / ws.length;
    head[r0] = Math.max(head[r0], mean);
  }
  let nHead = 0;
  while (nHead < rows.length - 1 && head[nHead] > 0) nHead++;
  const C = cols.length, inRow = new Map();
  out.forEach(([r0, r1], k) => { for (let r = r0; r <= r1; r++) { if (!inRow.has(r)) inRow.set(r, []); inRow.get(r).push(k); } });
  for (const [r, ks] of inRow) {
    if (r < nHead || ks.length !== 1 || C < 3) continue;
    const [r0, r1, c0, , ws] = out[ks[0]];
    if (r0 === r1 && c0 > 0 && (texts === null || ws.some((i) => chars(texts[i]).some(isAlpha)))) out[ks[0]] = [r0, r1, 0, C - 1, ws];
  }
  return { cells: out, nHead, outside, nRows: rows.length, nCols: cols.length };
}

const LEADER_DOTS = /(\s+[.·…]+)+$/u;

// table_rel.table_html
export function relTableHtml(st, words) {
  const R = st.nRows, C = st.nCols;
  if (R < 2 && C < 2) return null;
  const occ = new Int32Array(R * C).fill(-1);
  const anchors = new Map();
  st.cells.forEach(([r0, r1_, c0, c1_, ws], k) => {
    let r1 = r1_, c1 = c1_;
    let clash = false;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (occ[r * C + c] >= 0) clash = true;
    if (clash) {
      r1 = r0; c1 = c0;
      if (occ[r0 * C + c0] >= 0) { anchors.get(occ[r0 * C + c0])[2].push(...ws); return; }
    }
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) occ[r * C + c] = k;
    anchors.set(k, [[r0, c0], [r1 - r0 + 1, c1 - c0 + 1], ws.slice()]);
  });
  const text = (ws) => {
    const s = ws.slice().sort((a, b) => words[a].line - words[b].line || words[a].box[0] - words[b].box[0]);
    const t = s.map((i) => words[i].text).join(" ");
    return t.replace(LEADER_DOTS, "") || t;
  };
  const bySlot = new Map();
  for (const a of anchors.values()) bySlot.set(a[0][0] * C + a[0][1], a);
  const out = ["<table>"];
  for (let r = 0; r < R; r++) {
    const tag = r < st.nHead ? "th" : "td";
    let tds = "";
    for (let c = 0; c < C; c++) {
      const a = bySlot.get(r * C + c);
      if (a) {
        const [, [rs, cs], ws] = a;
        const attr = (rs > 1 ? ` rowspan="${rs}"` : "") + (cs > 1 ? ` colspan="${cs}"` : "");
        tds += `<${tag}${attr}>${htmlEscape(text(ws))}</${tag}>`;
      } else if (occ[r * C + c] < 0) tds += `<${tag}></${tag}>`;
    }
    out.push("<tr>" + tds + "</tr>");
  }
  out.push("</table>");
  const pre = st.outside.length ? text(st.outside) : "";
  return (pre ? pre + "\n\n" : "") + out.join("\n");
}

// table_rel.read_table. nets: {rel(inputs) -> {pair, tag}, split(x, h, w) -> logits, nVocab, nFeat}
export async function readTable(nets, gray, lines, isSpace, decodeText, mirror = false, colSpans = "geo") {
  const words = wordsOf(lines, isSpace, decodeText);
  if (words.length < 2) return null;
  if (mirror) {
    const W = gray.w;
    const flipped = img(gray.w, gray.h);
    for (let y = 0; y < gray.h; y++) for (let x = 0; x < W; x++) flipped.data[y * W + x] = gray.data[y * W + W - 1 - x];
    gray = flipped;
    for (const w of words) { const [x0, y0, x1, y1] = w.box; w.box = [W - x1, y0, W - x0, y1]; }
    words.sort((a, b) => a.line - b.line || a.box[0] - b.box[0]);
    const byLine = new Map();
    for (const w of words) { if (!byLine.has(w.line)) byLine.set(w.line, []); byLine.get(w.line).push(w); }
    for (const ws of byLine.values()) ws.forEach((w, k) => { w.pos = k; w.n = ws.length; });
  }
  const boxes = words.map((w) => w.box.map(f32));
  const bbox = [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
  const n = words.length;
  let feat = wordFeatures(words, gray, bbox), nf = N_FEAT_BASE;
  if (nets.nFeat > N_FEAT_BASE) {
    const lineH = median(boxes.map((b) => f32(b[3] - b[1])));
    const maps = nets.split ? await splitMaps(nets.split, gray, bbox, lineH) : null;
    const sf = splitFeatures(boxes, maps);
    const all = new Float32Array(n * (N_FEAT_BASE + N_SPLIT));
    for (let i = 0; i < n; i++) { all.set(feat.subarray(i * N_FEAT_BASE, (i + 1) * N_FEAT_BASE), i * 41); all.set(sf.subarray(i * N_SPLIT, (i + 1) * N_SPLIT), i * 41 + N_FEAT_BASE); }
    feat = all;
    nf = N_FEAT_BASE + N_SPLIT;
  }
  const inp = { feat: { dtype: "f32", dims: [1, n, nf], data: feat }, box: { dtype: "f32", dims: [1, n, 4], data: normBoxes(boxes) } };
  if (nets.nVocab) inp.wid = { dtype: "i64", dims: [1, n], data: wordIds(words.map((w) => w.text), nets.nVocab) };
  const { pair, tag } = await nets.rel(inp);
  const st = decode(pair.data, tag.data, boxes, colSpans, words.map((w) => w.text));
  return st ? relTableHtml(st, words) : null;
}

// ------------------------------------------------------------------ table_verify

const TR = /<tr[^>]*>(.*?)<\/tr>/gsu, TD = /<t[dh]([^>]*)>(.*?)<\/t[dh]>/gsu, SPAN = /colspan="(\d+)"/u, TAG = /<[^>]+>/gu;
const NUM = /^[\s$€£¥%()+\-–.,:/0-9]+$/u;
const MATH = /\$|\\[A-Za-z]+|[=+×÷±∑∫√∞≤≥≠≈^_{}]/gu;
const WHOLE_MATH = /^\$[^$]+\$$/u;
const SENT = /[.!?。！？]$/u;
const unescape = (s) => s.replace(/&(lt|gt|quot|#x27|#39|amp);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'", amp: "&" })[e]);

export function parseTable(t) {
  const rows = [];
  for (const [, r] of t.matchAll(TR)) {
    const cells = [];
    for (const [, attr, body] of r.matchAll(TD)) {
      const sm = attr.match(SPAN);
      const span = sm ? parseInt(sm[1], 10) : 1;
      cells.push(pyStrip(unescape(body.replace(TAG, " "))), ...Array(span - 1).fill(""));
    }
    rows.push(cells);
  }
  return rows;
}

// table_verify._any_run over rows of a 0/1 image [h, w]
function anyRun(ink, h, w, length) {
  const a = length >> 1, b = length - 1 - a;
  const out = new Uint8Array(h);
  const allOn = (row, i, j) => { for (let x = i; x < j; x++) if (!row[x]) return false; return true; };
  for (let y = 0; y < h; y++) {
    const row = ink.subarray(y * w, (y + 1) * w);
    let hit = allOn(row, 0, w) || (b + 1 <= w && allOn(row, 0, b + 1)) || (a + 1 <= w && allOn(row, w - a - 1, w));
    if (!hit && length <= w) {
      let run = 0;
      for (let x = 0; x < w && !hit; x++) { run = row[x] ? run + 1 : 0; if (run >= length) hit = true; }
    }
    out[y] = hit ? 1 : 0;
  }
  return out;
}

const pctile50 = (vals) => { const s = Float64Array.from(vals).sort(); const x = 0.5 * (s.length - 1), i = Math.floor(x), g = x - i; return i + 1 < s.length ? s[i] + (s[i + 1] - s[i]) * g : s[i]; };

export function ruling(gray, box) {
  if (!gray) return [0.0, 0.0];
  const H = gray.h, W = gray.w;
  const x0 = Math.trunc(Math.max(0, box[0] - 4)), y0 = Math.trunc(Math.max(0, box[1] - 4));
  const x1 = Math.trunc(Math.min(W, box[2] + 4)), y1 = Math.trunc(Math.min(H, box[3] + 4));
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0 || h <= 0 || Math.min(w, h) < 4) return [0.0, 0.0];
  const c = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) c.set(gray.data.subarray((y + y0) * W + x0, (y + y0) * W + x1), y * w);
  const t = Math.max(0, Math.min(160, Math.trunc(pctile50(c)) - 30));
  const ink = c.map((v) => (v < t ? 1 : 0));
  const inkT = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) inkT[x * h + y] = ink[y * w + x];
  const hr = anyRun(ink, h, w, Math.max(8, Math.trunc(w / 3))), vr = anyRun(inkT, w, h, Math.max(8, Math.trunc(h / 3)));
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  return [mean(hr), mean(vr)];
}

const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const std = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

function alignment(b) {
  const h = median(b.map((x) => f32(x[3] - x[1]))) || 1.0;
  const cy = b.map((x) => f32(f32(x[1] + x[3]) / 2));
  const order = cy.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  const rows = [];
  for (const i of order) {
    if (rows.length && Math.abs(cy[i] - mean(rows.at(-1).map((j) => cy[j]))) < 0.5 * h) rows.at(-1).push(i);
    else rows.push([i]);
  }
  const gaps = [];
  for (const r of rows) {
    const xs = r.slice().sort((p, q) => b[p][0] - b[q][0]);
    for (let k = 1; k < xs.length; k++) gaps.push(f32(b[xs[k]][0] - b[xs[k - 1]][2]) / h);
  }
  const edges = (v) => { const s = Float64Array.from(v).sort(); let e = 1; for (let k = 1; k < s.length; k++) if (s[k] - s[k - 1] > 0.5 * h) e++; return s.length ? e : 0; };
  const n = b.length;
  const multi = rows.filter((r) => r.length >= 2);
  const widths = b.map((x) => f32(x[2] - x[0]));
  const span = Math.max(...b.map((x) => x[2])) - Math.min(...b.map((x) => x[0]));
  return {
    g_rows: Math.log1p(rows.length),
    g_lines_row: n / Math.max(1, rows.length),
    g_multi_rows: multi.length / Math.max(1, rows.length),
    g_gap: gaps.length ? Math.log1p(Math.max(0.0, median(gaps))) : 0.0,
    g_gap_cv: gaps.length > 1 ? std(gaps) / Math.max(1e-6, mean(gaps.map(Math.abs))) : 0.0,
    g_left_edges: edges(b.map((x) => x[0])) / Math.max(1, n),
    g_right_edges: edges(b.map((x) => x[2])) / Math.max(1, n),
    g_width_cv: std(widths) / Math.max(1e-6, mean(widths)),
    g_wide_lines: mean(widths.map((v) => (v > 0.6 * span ? 1 : 0))),
  };
}

function blockFeatures(blk, boxes, texts, cls, htmlTable, gray, nTables, headsOk) {
  const b = blk.map((i) => boxes[i].slice(0, 4).map(f32));
  const H = gray ? gray.h : Math.max(...boxes.map((x) => x[3])), W = gray ? gray.w : Math.max(...boxes.map((x) => x[2]));
  const bb = [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))];
  const hts = b.map((x) => f32(x[3] - x[1]));
  const pageH = median(boxes.map((x) => f32(f32(x[3]) - f32(x[1])))) || 1.0;
  const rows = parseTable(htmlTable);
  const ncol = rows.length ? rows.map((r) => r.length) : [0];
  const maxc = Math.max(...ncol);
  const cells = rows.flat(), full = cells.filter((c) => c);
  const lt = blk.map((i) => pyStrip(texts[i]));
  const alltxt = lt.join(" ");
  let kv = 0.0;
  if (maxc === 2 && rows.length)
    kv = rows.filter((r) => r.length === 2 && r[0] && r[1] && (r[0].endsWith(":") || (chars(r[0]).length <= 40 && !NUM.test(r[0])))).length / rows.length;
  const z = new Float64Array(10);
  for (const i of blk) for (let c = 0; c < 10; c++) z[c] = f32(z[c] + cls[i * 10 + c]);
  const zm = Math.max(...z);
  const e = Array.from(z, (v) => Math.exp(v - zm)), es = e.reduce((s, v) => s + v, 0);
  const f = {
    lines: Math.log1p(blk.length),
    rows: Math.log1p(rows.length),
    cols: Math.log1p(median(ncol)),
    maxcols: Math.log1p(maxc),
    cells: Math.log1p(cells.length),
    rows_le3: rows.length <= 3 ? 1 : 0,
    cols_2: maxc === 2 ? 1 : 0,
    fill: full.length / Math.max(1, rows.length * maxc),
    words_cell: Math.log1p(full.length ? mean(full.map((c) => pySplit(c).length)) : 0.0),
    num_cells: full.filter((c) => NUM.test(c)).length / Math.max(1, full.length),
    kv2: kv,
    math_tok: (alltxt.match(MATH) ?? []).length / Math.max(1, pySplit(alltxt).length),
    whole_math: lt.filter((t) => WHOLE_MATH.test(t)).length / Math.max(1, lt.length),
    sent_end: lt.filter((t) => SENT.test(t)).length / Math.max(1, lt.length),
    chars_line: Math.log1p(lt.length ? mean(lt.map((t) => chars(t).length)) : 0.0),
    lh_cv: std(hts) / Math.max(1e-6, mean(hts)),
    lh_rel: median(hts) / pageH,
    area: ((bb[2] - bb[0]) * (bb[3] - bb[1])) / Math.max(1.0, W * H),
    width: (bb[2] - bb[0]) / Math.max(1.0, W),
    tables_page: Math.log1p(nTables),
    rule_h: 0.0,
    rule_v: 0.0,
    heads_ok: headsOk ? 1 : 0,
  };
  e.forEach((v, k) => { f[`cls_${k}`] = f32(v / es); });
  return Object.assign(f, alignment(b));
}

export class TableVerifier {
  constructor(m) {
    this.names = m.features; this.mean = m.mean; this.scale = m.scale; this.w = m.weights; this.b = m.bias; this.threshold = m.threshold;
  }
  pFalse(f) {
    let z = this.b;
    this.names.forEach((k, i) => { const v = Number.isFinite(f[k]) ? f[k] : 0; z += ((v - this.mean[i]) / this.scale[i]) * this.w[i]; });
    z = Math.min(Math.max(z, -50), 50);
    return 1 / (1 + Math.exp(-z));
  }
  decided(f) {
    const out = new Set();
    for (const v of [0.0, 1.0]) for (const u of [0.0, 1.0]) out.add(this.pFalse({ ...f, rule_h: v, rule_v: u }) >= this.threshold);
    return out.size === 1 ? [...out][0] : null;
  }
  // -> [cls, tables] with every false table relabelled (the inputs when none is)
  apply(boxes, texts, order, cls, same, n, cells, tables, gray) {
    const blocks = splitBlocks(order, same, n).filter((b) => clsArgmax(cls, b) === TABLE);
    let outCls = cls, outTab = tables;
    for (const blk of blocks) {
      const key = blk.join(",");
      let html, tsr;
      if (tables && tables.has(key)) { html = tables.get(key); tsr = 1.0; }
      else { const parts = []; blockPart(parts, blk, boxes, texts, cls, true, cells); html = parts.length ? parts[0] : ""; tsr = 0.0; }
      const f = blockFeatures(blk, boxes, texts, cls, html, gray, blocks.length, false);
      f.tsr = tsr;
      let isFalse = this.decided(f);
      if (isFalse === null) {
        const b = blk.map((i) => boxes[i]);
        [f.rule_h, f.rule_v] = ruling(gray, [Math.min(...b.map((x) => x[0])), Math.min(...b.map((x) => x[1])), Math.max(...b.map((x) => x[2])), Math.max(...b.map((x) => x[3]))]);
        isFalse = this.pFalse(f) >= this.threshold;
      }
      if (isFalse) {
        if (outCls === cls) { outCls = Float32Array.from(cls); outTab = tables ? new Map(tables) : tables; }
        for (const i of blk) outCls[i * 10 + TABLE] = -1e4;
        if (outTab) outTab.delete(key);
      }
    }
    return [outCls, outTab];
  }
}
