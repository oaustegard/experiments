// Page orientation and text detection: det.py, and the parts of engine.py that decide how a page is turned
// (turnUpright) and whether a short image is one line (countTextRows). PLAN.md 4.4.
// cfg is manifest.json's "defaults", with its Python names. The float32 helpers at the top reproduce NumPy's
// results to the bit; route.js, rec.js and hw.js use them too.
import { img, pyRound, resize, rot90, adaptiveInv, openLine, closeEllipse15, dilate3x5, components, histogram, percentileHist, median } from "./imgproc.js";
import { letterbox, cropBox32, packImgs } from "./crops.js";

const f32 = Math.fround;
const STRIDE = 2;
const REG_CLASSES = ["image", "signature", "barcode", "qr_code"];         // the four channels Nets.det returns

// ---- NumPy arithmetic ----

const EXP_P = [5.082762527590693718096e-4, 6.757896990527504603057e-3, 5.114512081637298353406e-2, 0.2473615434895520810817,
  0.7257664613233124478488, 0.9999999999980870924916].map(f32);
const EXP_Q1 = f32(-0.2742335390411667452936), EXP_Q2 = f32(2.159509375685829852307e-2);
const LOG2E = f32(1.4426950408889634), LN2_HI = f32(-0.693145752), LN2_LO = f32(-1.42860677e-6);

// np.exp of a float32. NumPy's vector version is off by one in the last place on a third of the values, and
// confidences are compared with each other, so it is copied: a quotient of polynomials, fused multiply-adds
export function expF32(x) {
  const q = f32(f32(f32(x * LOG2E) + 12582912) - 12582912);
  const r = f32(q * LN2_LO + f32(q * LN2_HI + x));
  let n = EXP_P[0];
  for (let i = 1; i < 6; i++) n = f32(n * r + EXP_P[i]);
  return f32(f32(n / f32(f32(EXP_Q2 * r + EXP_Q1) * r + 1)) * 2 ** q);
}
// runtime.sigmoid of a float32
export const sigmoid = (x) => f32(1 / f32(1 + expF32(-Math.min(40, Math.max(-40, x)))));

// runtime.softmax of one short row (fewer than 8 values, which NumPy adds up in order)
export function softmax(row) {
  const m = row.reduce((a, b) => Math.max(a, b), -Infinity), e = Float32Array.from(row, (v) => expF32(f32(v - m)));
  const sum = e.reduce((a, b) => f32(a + b), 0);
  return e.map((v) => v / sum);
}
export function argmax(a, from = 0, to = a.length) {
  let k = from;
  for (let i = from + 1; i < to; i++) if (a[i] > a[k]) k = i;
  return k - from;
}

// NumPy's pairwise sum; r rounds each partial sum to the array's type
function pairwise(a, o, n, r) {
  if (n < 8) {
    let s = 0;
    for (let i = 0; i < n; i++) s = r(s + a[o + i]);
    return s;
  }
  if (n > 128) {
    let half = n >> 1;
    half -= half % 8;
    return r(pairwise(a, o, half, r) + pairwise(a, o + half, n - half, r));
  }
  const t = Array.from({ length: 8 }, (_, k) => a[o + k]);
  let i = 8;
  for (; i < n - (n % 8); i += 8) for (let k = 0; k < 8; k++) t[k] = r(t[k] + a[o + i + k]);
  let s = r(r(r(t[0] + t[1]) + r(t[2] + t[3])) + r(r(t[4] + t[5]) + r(t[6] + t[7])));
  for (; i < n; i++) s = r(s + a[o + i]);
  return s;
}
// np.mean: in float32 for a Float32Array, otherwise in float64. NumPy hands its sum 8192 values at a time
export function mean(a) {
  const r = a instanceof Float32Array ? f32 : (v) => v;
  let s = 0;
  for (let i = 0; i < a.length; i += 8192) s = r(s + pairwise(a, i, Math.min(8192, a.length - i), r));
  return r(s / a.length);
}

// sigmoid(logits) > thr as a 0/1 mask; the exact sigmoid is needed only next to the threshold
export function aboveThr(logits, thr) {
  const out = new Uint8Array(logits.length), t = f32(thr), cut = Math.log(thr / (1 - thr));
  for (let i = 0; i < out.length; i++) {
    const v = logits[i];
    out[i] = v > cut + 1e-3 ? 1 : v < cut - 1e-3 ? 0 : +(sigmoid(v) > t);
  }
  return out;
}

const rint1 = (v) => pyRound(v * 10) / 10;                                 // np.round(v, 1)
export const boxKey = (b) => b.map(rint1).join();

// ---- decoding the detector's maps ----

// calls f(x, y, w, h, area, label, lab) for every component of at least minArea pixels
function eachComponent(mask, w, h, minArea, f) {
  const { n, lab, stats } = components(mask, w, h);
  for (let i = 1; i <= n; i++) {
    const [x, y, cw, ch, area] = stats.subarray(5 * i, 5 * i + 5);
    if (area >= minArea) f(x, y, cw, ch, area, i, lab);
  }
}
// the indices of one component's pixels, in raster order
function pixels(x, y, cw, ch, area, label, lab, w) {
  const at = new Int32Array(area);
  for (let yy = y, n = 0; yy < y + ch; yy++)
    for (let p = yy * w + x, e = p + cw; p < e; p++) if (lab[p] === label) at[n++] = p;
  return at;
}

export function decodeBoxes(seg, dist, h, w, thr = 0.5, minArea = 3) {
  const out = [], up = dist.subarray(0, w * h), down = dist.subarray(w * h);
  eachComponent(aboveThr(seg, thr), w, h, minArea, (x, y, cw, ch, area, label, lab) => {
    const at = pixels(x, y, cw, ch, area, label, lab, w);
    const top = mean(Float64Array.from(at, (p) => Math.floor(p / w) + 0.5 - up[p]));
    const bot = mean(Float64Array.from(at, (p) => Math.floor(p / w) + 0.5 + down[p]));
    const lh = Math.max(1, bot - top);
    out.push([(x - 0.15 * lh) * STRIDE, top * STRIDE, (x + cw + 0.15 * lh) * STRIDE, bot * STRIDE]);
  });
  return out;
}

export function decodeQuads(seg, dist, h, w, thr = 0.5, minArea = 3) {
  const out = [], up = dist.subarray(0, w * h), down = dist.subarray(w * h);
  eachComponent(aboveThr(seg, thr), w, h, minArea, (x, y, cw, ch, area, label, lab) => {
    const at = pixels(x, y, cw, ch, area, label, lab, w);
    const ys = Float64Array.from(at, (p) => Math.floor(p / w) + 0.5), xs = Float64Array.from(at, (p) => (p % w) + 0.5);
    if (ch >= 6 && ch >= 3 * cw) {                                          // a vertical line
      const top = mean(ys.map((v, i) => v - up[at[i]])), bot = mean(ys.map((v, i) => v + down[at[i]]));
      if (bot - top >= 2.5 * cw / 0.4) {
        const xc = x + cw / 2, th = cw / 0.4, x0 = (xc - th / 2) * STRIDE, x1 = (xc + th / 2) * STRIDE, y0 = top * STRIDE, y1 = bot * STRIDE;
        out.push([[x0, y0, x1, y1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]);
        return;
      }
    }
    let k = 0;
    if (cw >= 4) {                                                         // np.polyfit(xs, ys, 1)[0]
      const mx = mean(xs), my = mean(ys);
      let sxy = 0, sxx = 0;
      for (let i = 0; i < area; i++) { const dx = xs[i] - mx; sxy += dx * (ys[i] - my); sxx += dx * dx; }
      k = Math.max(-0.6, Math.min(0.6, sxy / sxx));
    }
    const c0 = mean(ys.map((v, i) => v - k * xs[i]));
    const top = mean(ys.map((v, i) => v - up[at[i]] - k * xs[i])) - c0;
    const bot = mean(ys.map((v, i) => v + down[at[i]] - k * xs[i])) - c0;
    const lh = Math.max(1, (bot - top) / Math.sqrt(1 + k * k)), xa = x - 0.15 * lh, xb = x + cw + 0.15 * lh;
    const q = [[xa, top], [xb, top], [xb, bot], [xa, bot]].map(([px, e]) => [px * STRIDE, (c0 + k * px + e) * STRIDE]);
    const qx = q.map((p) => p[0]), qy = q.map((p) => p[1]);
    out.push([[Math.min(...qx), Math.min(...qy), Math.max(...qx), Math.max(...qy)], q]);
  });
  return out;
}

// reg: the four channels of Nets.det. close: classes whose mask is closed with the 15 x 15 ellipse first
export function decodeRegions(reg, h, w, thr = 0.5, close = ["signature"], minArea = 4) {
  const out = [], n = w * h;
  REG_CLASSES.forEach((cls, k) => {
    const lg = reg.subarray(k * n, (k + 1) * n);
    let m = aboveThr(lg, thr);
    if (close.includes(cls)) m = closeEllipse15(m, w, h);
    eachComponent(m, w, h, minArea, (x, y, cw, ch, area, label, lab) => {
      const ex = cw / 0.8 * 0.1, ey = ch / 0.8 * 0.1;
      const score = mean(Float32Array.from(pixels(x, y, cw, ch, area, label, lab, w), (p) => sigmoid(lg[p])));
      out.push({ cls, bbox: [(x - ex) * STRIDE, (y - ey) * STRIDE, (x + cw + ex) * STRIDE, (y + ch + ey) * STRIDE], score });
    });
  });
  return out;
}

// ---- the page before detection ----

// each gray value through (v - lo) * gain, clipped and truncated as .astype(np.uint8) does
function stretch(g, lo, gain) {
  const lut = Uint8Array.from({ length: 256 }, (_, v) => Math.trunc(Math.min(255, Math.max(0, (v - lo) * gain))));
  return img(g.w, g.h, g.data.map((v) => lut[v]));
}

// normalize_dark_microfilm: lifts dim scans, returns every other page unchanged
export function normalizeDark(gray) {
  const h = histogram(gray.data), n = gray.data.length, p50 = percentileHist(h, n, 50), p95 = percentileHist(h, n, 95);
  return p95 >= 40 && p95 < 200 && p50 >= 25 && p50 < 150 ? stretch(gray, 0, 242 / p95) : gray;
}

// detect_vertical_rules: thin unbroken vertical lines, as a 0/1 map
export function verticalRules(gray) {
  const { w, h } = gray, len = Math.max(60, Math.trunc(h * 0.08)), out = new Uint8Array(w * h);
  eachComponent(openLine(adaptiveInv(gray, 12), w, h, len, true), w, h, 0, (x, y, cw, ch, area, label, lab) => {
    if (cw > 12 || ch < len || x <= 15 || x + cw >= w - 15) return;
    // the whole bounding box is written, zeros too, so a later rule can clear part of an earlier one
    for (let yy = y; yy < y + ch; yy++) for (let p = yy * w + x, e = p + cw; p < e; p++) out[p] = +(lab[p] === label);
  });
  return out;
}

// which quarter turn the page model sees (k, counter-clockwise turns that make it upright) and how sure it is
export async function orientPage(nets, gray) {
  const S = 512, sc = S / Math.max(gray.h, gray.w), tw = Math.max(1, Math.trunc(gray.w * sc)), th = Math.max(1, Math.trunc(gray.h * sc));
  const t = resize(gray, tw, th, "area"), c = img(S, S);
  c.data.fill(255);
  for (let y = 0; y < th; y++) c.data.set(t.data.subarray(y * tw, (y + 1) * tw), y * S);
  const pr = softmax(await nets.orientPage(packImgs([c], S).x)), k = argmax(pr);
  return { k, p: pr[k] };
}

// ---- detection ----

function firstCanvas(gray, cfg) {
  const [H, W] = cfg.det_canvas;
  return (cfg.det_landscape ?? true) && gray.w > gray.h * 1.15 && H > W ? [W, H] : [H, W];
}
async function runDet(nets, gray, H, W, regions) {
  const { x, s } = letterbox(gray, H, W);
  return { H, W, s, out: await nets.det(x, H, W, regions) };
}
// the canvas that shows the page k times larger than scale s does
const zoomCanvas = (gray, s, k) => [Math.ceil(gray.h * s * k / 32) * 32, Math.ceil(gray.w * s * k / 32) * 32];

// the median line height on the canvas, or null when there is too little text to tell
function lineHeight({ seg, dist, w, h }, thr) {
  const m = aboveThr(seg, thr), n = w * h, hs = new Float32Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) if (m[i]) hs[c++] = f32(f32(dist[i] + dist[n + i]) * 2);
  return c > 50 ? median(hs.subarray(0, c)) : null;
}

// line_flip_vote: up to 30 of the widest lines, each asked whether it is upside down. cache is the first pass, which
// detectPage can use again on the same page
export async function flipVote(nets, gray, cfg, { regions = true } = {}) {
  const cache = await runDet(nets, gray, ...firstCanvas(gray, cfg), regions), long = Math.max(gray.h, gray.w);
  let v = cache;
  if (cfg.adaptive ?? true) {
    const mh = lineHeight(cache.out, 0.5), s = cache.s;
    if (mh !== null && mh < 8) {
      const k = Math.min(Math.max(cfg.adaptive_max ?? 2048, 2560) / long, 20 / Math.max(mh, 1) * s) / s;
      if (k > 1.15) v = await runDet(nets, gray, ...zoomCanvas(gray, s, k), false);
    }
  }
  const boxes = decodeBoxes(v.out.seg, v.out.dist, v.out.h, v.out.w).map((b) => b.map((c) => c / v.s))
    .filter((b) => b[2] - b[0] > 3 * (b[3] - b[1]) && b[3] - b[1] >= 6)
    .sort((a, b) => (b[2] - b[0]) - (a[2] - a[0])).slice(0, 30);
  const crops = [];
  for (const b of boxes) {
    let c = cropBox32(gray, b);
    if (!c || c.w < 12) continue;
    const h = histogram(c.data), lo = percentileHist(h, c.data.length, 5), hi = percentileHist(h, c.data.length, 95);
    if (hi - lo >= 15 && hi < 220) c = stretch(c, lo, 245 / Math.max(hi - lo, 1));
    if (c.w > 384) {                                                        // the middle 384 columns
      const x0 = (c.w - 384) >> 1, m = img(384, c.h);
      for (let y = 0; y < c.h; y++) m.data.set(c.data.subarray(y * c.w + x0, y * c.w + x0 + 384), y * 384);
      c = m;
    }
    crops.push(c);
  }
  if (!crops.length) return { n: 0, mean: 0, share: 0, cache };
  const { x, B, W, widths } = packImgs(crops, 16, 16);
  const p = Float32Array.from(await nets.orientLine(x, B, W, widths), sigmoid);
  return { n: B, mean: mean(p), share: p.filter((q) => q > 0.5).length / B, cache };
}

// engine.predict_image, step 2: turns the page upright. rotK: counter-clockwise quarter turns applied; cache: for detectPage
export async function turnUpright(nets, gray, cfg, opts) {
  const { k: pk, p: pp } = await orientPage(nets, gray), minLines = cfg.orient2_min_lines ?? 5, voteT = cfg.orient2_vote ?? 0.8;
  let rotK = (pk === 1 || pk === 3) && pp >= (cfg.orient2_thr ?? 0.9) ? pk : 0;
  let page = rotK ? rot90(gray, rotK) : gray, v = await flipVote(nets, page, cfg, opts);
  if (rotK && v.n < minLines) {                                             // too few lines this way: try the page as it came
    const v0 = await flipVote(nets, gray, cfg, opts);
    if (v0.n > v.n) { rotK = 0; page = gray; v = v0; }
  }
  const flip = v.n >= minLines ? v.mean >= voteT && v.share >= voteT : pk === 2 && pp >= 0.98;
  if (flip) { rotK = (rotK + 2) % 4; page = rot90(page, 2); }
  return { gray: page, rotK, cache: flip ? null : v.cache, orient: { pk, pp, nl: v.n, mean: v.mean, share: v.share, flip } };
}

// detect_page. boxes are rounded to 0.1 px and are the keys of qmap, whose quads are not rounded.
// regs lack upstream's "separator" class, which nothing reads
export async function detectPage(nets, gray, cfg, cache = null, { regions = true } = {}) {
  const { w: Ww, h: Hh } = gray, [H0, W0] = firstCanvas(gray, cfg), long = Math.max(Hh, Ww);
  const pass1 = cache && cache.H === H0 && cache.W === W0 ? cache : await runDet(nets, gray, H0, W0, regions);
  const inPage = (b, s) => [Math.max(0, b[0] / s), Math.max(0, b[1] / s), Math.min(Ww, b[2] / s), Math.min(Hh, b[3] / s)];
  let regs = [];
  if (regions && pass1.out.reg) {
    const allow = cfg.region_classes ?? [];
    regs = decodeRegions(pass1.out.reg, pass1.out.h, pass1.out.w, cfg.reg_thr ?? 0.5, (cfg.reg_close ?? 15) ? ["signature"] : [])
      .filter((r) => !allow.length || allow.includes(r.cls)).map((r) => ({ ...r, bbox: inPage(r.bbox, pass1.s) }));
  }

  // small print: a second pass on a larger canvas
  let thr = cfg.det_thr ?? 0.5, v = pass1, seg = pass1.out.seg;
  const mh = (cfg.adaptive ?? true) ? lineHeight(pass1.out, thr) : null;
  if (mh !== null) {
    const dense = mh < (cfg.adaptive_dense_trig ?? 9), s = pass1.s, trig = cfg.adaptive_trig ?? 12, max = cfg.adaptive_max ?? 2048;
    const amax = long >= 2400 || dense ? Math.max(max, 2560) : max;
    const k = Math.min(amax / long, (dense ? cfg.adaptive_mh_dense ?? 22 : cfg.adaptive_mh ?? 18) / Math.max(mh, 1) * s) / s;
    if (k > 1.15 && (trig <= 0 || mh < trig)) {
      v = await runDet(nets, gray, ...zoomCanvas(gray, s, k), false);
      seg = v.out.seg;
      if (dense) {
        thr = cfg.det_dense_thr ?? 0.6;
        if (cfg.det_col_rule_cut ?? true) seg = cutAtRules(gray, v);
      }
    }
  }
  const qmap = new Map(), boxes = new Map();
  for (const [b, q] of decodeQuads(seg, v.out.dist, v.out.h, v.out.w, thr)) {
    const r = inPage(b, v.s).map(rint1), key = r.join();
    boxes.set(key, r);
    qmap.set(key, q.map((p) => p.map((c) => c / v.s)));
  }
  return { boxes: [...boxes.values()], qmap, regs };
}

// the logits with text removed under vertical column rules, so that lines of two columns do not join
function cutAtRules(gray, { W, s, out: { seg, w, h } }) {
  const rules = verticalRules(gray);
  if (!rules.includes(1)) return seg;
  const nh = Math.max(1, Math.trunc(gray.h * s)), nw = Math.max(1, Math.trunc(gray.w * s)), half = new Uint8Array(w * h);
  const r = resize(img(gray.w, gray.h, rules.map((v) => v * 255)), nw, nh, "area").data;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) if (r[y * nw + x]) half[(y >> 1) * (W >> 1) + (x >> 1)] = 1;
  const cut = dilate3x5(half, w, h);
  return seg.map((v, i) => (cut[i] ? -10 : v));
}

// engine._count_text_rows: rows of text stacked in a short image; words of one line count once, specks not at all
export function countTextRows(boxes, width) {
  if (!boxes.length) return 0;
  const minH = Math.max(8, 0.45 * boxes.reduce((m, b) => Math.max(m, b[3] - b[1]), -Infinity)), rows = [];
  const kept = boxes.filter((b) => b[3] - b[1] >= minH).sort((a, b) => 0.5 * (a[1] + a[3]) - 0.5 * (b[1] + b[3]));
  if (!kept.length) return 0;
  for (const [x0, y0, x1, y1] of kept) {
    const bw = Math.max(0, x1 - x0), bh = Math.max(1, y1 - y0);
    const r = rows.find((r) => Math.min(r[1], y1) - Math.max(r[0], y0) >= 0.2 * Math.min(bh, Math.max(1, r[1] - r[0])));
    if (r) { r[0] = Math.min(r[0], y0); r[1] = Math.max(r[1], y1); r[2] += bw; } else rows.push([y0, y1, bw]);
  }
  const widest = Math.max(...rows.map((r) => r[2]));
  return rows.filter((r) => r[2] >= Math.max(0.15 * width, 0.18 * widest, 2.5 * (r[1] - r[0]))).length;
}

// maps the 0..1000 coordinates of the upright page back to the page as it came, in place
export function unrotate(obj, k) {
  if (!k) return;
  const f = [null, (x, y) => [1000 - y, x], (x, y) => [1000 - x, 1000 - y], (x, y) => [y, 1000 - x]][k];
  if (Array.isArray(obj)) { for (const v of obj) unrotate(v, k); return; }
  if (obj === null || typeof obj !== "object") return;
  for (const [key, v] of Object.entries(obj)) {
    if (["bbox", "value_bbox", "box_bbox"].includes(key) && Array.isArray(v) && v.length === 4 && v.every((t) => typeof t === "number")) {
      const [a0, b0] = f(v[0], v[1]), [a1, b1] = f(v[2], v[3]);
      obj[key] = [Math.min(a0, a1), Math.min(b0, b1), Math.max(a0, a1), Math.max(b0, b1)];
    } else if (key === "quad" && Array.isArray(v) && Array.isArray(v[0])) obj[key] = v.map((p) => f(p[0], p[1]));
    else if (key !== "page") unrotate(v, k);
  }
}
