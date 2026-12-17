// Indra OCR in the browser: indra-ocr 1.1.2's OCR path (pipeline.py, det_post.py,
// rec_preproc.py, line_mask.py), ported to JS around the WebGPU networks in nets.js.
//
//   const ocr = await Indra.load("models/s4c/");
//   const page = await ocr.read({ w, h, data });   // 8-bit grayscale page
//   page.markdown, page.lines [{box, text, conf}], page.blocks
//
// The recognizers for other scripts (CJK, right-to-left, world) and their n-gram tables are
// fetched the first time the script classifier sends a line to them.

import { Gpu } from "./gpu.js";
import { components, img, isAreaDecimate, pyRound, resize, rot90, rotationMatrix, warpAffine } from "./imgproc.js";
import { ConvNet, OrderNet, Recognizer } from "./nets.js";
import { GpuOrderNet } from "./order.js";
import { loadModel } from "./pack.js";
import { BLOCK_CLASSES, GRID_LABELS, decodeBlocksOrder, lineFeatures, median, orderXycut, pageBlocks, pageMarkdown, xycutBlocks } from "./layout.js";
import { Vocab, flip, hasRtl, pySplit, pyStrip } from "./text.js";
import { isAlpha, isRtl, setExceptions } from "./uprops.js";
import { lmFactory } from "./lm.js";
import { Deskew } from "./deskew.js";
import { GpuCrops, cropPlan } from "./crops.js";
import { MATH_MIN, MATH_MIN_CONF, MathNet } from "./math.js";

const ADAPTIVE_MIN_H = 9.0, ADAPTIVE_TARGET_H = 12.0, ADAPTIVE_MAX_SIDE = 2048;
const SPLIT_GAP = 3.0, CELL_GAP = 1.8, GUTTER_GAP = 1.6, GUTTER_EDGES = 3;
const ORIENT_SIDE = 768, ORIENT_MIN = 0.95, VERTICAL = 4;
const MIN_CONF = 0.5, LM_GATE = 0.9, LM_ALPHA = 0.5, LM_BETA = 1.5, LM_BEAM = 8, LM_CAND_FLOOR = 3e-3;
const ROUTE_SURE = 0.95;
const DESKEW_MAX = 45.0, DESKEW_MIN = 0.3, PREVIEW_SIDE = 1600;
const PAD_X = 0.3, PAD_Y = 0.2, WIDTH_MULTIPLE = 8;
const CORE_X_SHRINK = 0.15, OUT_STRIDE = 2;
const GROUPS = ["base", "cjk", "rtl", "other"];
// math crops per batch, B x W: the encoder's first conv writes 2 KB per crop column
// (indra-ocr batches up to 16 x 64 x 640 columns; a line reads the same in any batch)
const MATH_AREA = 16384;

const now = () => performance.now();

// ------------------------------------------------------------------ page geometry

// rs: a resizer (gray, w, h, interp) -> image, sync or async (the GPU's for area decimation)
const cpuResize = (g, w, h, interp) => resize(g, w, h, interp);

async function shrinkTo(gray, side, rs = cpuResize) {
  const s = side / Math.max(gray.h, gray.w);
  return rs(gray, Math.max(1, pyRound(gray.w * s)), Math.max(1, pyRound(gray.h * s)), "area");
}

export async function preview(gray, side = PREVIEW_SIDE, rs = cpuResize) {
  const s = side / Math.max(gray.h, gray.w);
  return s >= 1 ? gray : shrinkTo(gray, side, rs);
}

async function inkThumb(gray, side, rs) {
  const t = await shrinkTo(gray, side, rs);
  for (let i = 0; i < t.data.length; i++) t.data[i] = 255 - t.data[i];
  return t;
}

function rowSharpness(ink, a) {
  const r = warpAffine(ink, rotationMatrix(ink.w / 2, ink.h / 2, a, 1), ink.w, ink.h, 0);
  let prev = null, s = 0;
  for (let y = 0; y < r.h; y++) {
    let p = 0;
    for (let x = 0; x < r.w; x++) p += r.data[y * r.w + x];
    if (prev !== null) s += (p - prev) ** 2;
    prev = p;
  }
  return s;
}

// np.arange: n = ceil((stop - start) / step), values start + i * ((start + step) - start)
const arange = (a, b, st) => { const out = []; const n = Math.ceil((b - a) / st), d = (a + st) - a; for (let i = 0; i < n; i++) out.push(a + i * d); return out; };

// pipeline.estimate_skew. `score(ink, angles)` gives each angle's row sharpness: on the CPU
// (rowSharpness) or the GPU (deskew.js), same arithmetic.
export async function estimateSkew(gray, side = 800, score = null, rs = cpuResize) {
  score ??= async (ink, angles) => angles.map((a) => rowSharpness(ink, a));
  const fine = await inkThumb(gray, side, rs);
  let m = 0;
  for (const v of fine.data) m += v;
  if (m / fine.data.length < 0.003 * 255) return 0.0;
  const coarse = await inkThumb(gray, Math.floor(side / 2), rs);
  const grid = arange(-DESKEW_MAX, DESKEW_MAX + 1e-6, 2.0);
  const scores = await score(coarse, grid);
  const top = scores.map((s, i) => [s, i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(-2).map((p) => grid[p[1]]);
  const starts = [...new Set([0.0, ...top])];
  const near = starts.flatMap((a0) => arange(a0 - 2.0, a0 + 2.0 + 1e-6, 0.5));
  const uniq = [...new Set(near)];
  const vals = await score(fine, uniq);
  const seen = new Map(uniq.map((a, i) => [a, vals[i]]));
  let a1 = near[0];
  for (const a of near) if (seen.get(a) > seen.get(a1)) a1 = a;
  const last = arange(a1 - 0.5, a1 + 0.5 + 1e-6, 0.1);
  const lv = await score(fine, last);
  let best = last[0], bv = -Infinity;
  last.forEach((a, i) => { if (lv[i] > bv) { bv = lv[i]; best = a; } });
  return best;
}

export function rotatePage(gray, deg) {
  return warpAffine(gray, rotationMatrix(gray.w / 2, gray.h / 2, deg, 1), gray.w, gray.h, "replicate");
}

function unrotateBox(box, deg, w, h) {
  const M = rotationMatrix(w / 2, h / 2, -deg, 1);
  const [x0, y0, x1, y1] = box;
  const xs = [], ys = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { xs.push(M[0] * x + M[1] * y + M[2]); ys.push(M[3] * x + M[4] * y + M[5]); }
  const cl = (v, hi) => Math.min(Math.max(v, 0), hi);
  return [cl(Math.min(...xs), w), cl(Math.min(...ys), h), cl(Math.max(...xs), w), cl(Math.max(...ys), h)].map((v) => pyRound(v * 10) / 10);
}

async function orientInput(gray, side = ORIENT_SIDE, rs = cpuResize) {
  const small = await shrinkTo(gray, side, rs);
  const out = new Float32Array(side * side);
  for (let y = 0; y < small.h; y++) for (let x = 0; x < small.w; x++) out[y * side + x] = Math.fround(1 - Math.fround(small.data[y * small.w + x] / 255));
  return out;
}

// ------------------------------------------------------------------ line crops

function percentiles(gray, x0, y0, x1, y1, qs = [0.02, 0.5, 0.98]) {
  const hist = new Float64Array(256);
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { hist[gray.data[y * gray.w + x]]++; n++; }
  const cum = new Float64Array(256);
  let c = 0;
  for (let i = 0; i < 256; i++) { c += hist[i]; cum[i] = c; }
  const ss = (v) => { let lo = 0, hi = 256; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] <= v) lo = m + 1; else hi = m; } return lo; };
  return qs.map((q) => {
    const x = q * (n - 1), i = Math.floor(x), g = x - i;
    const lo = ss(i), hi = ss(Math.min(i + 1, n - 1));
    const d = hi - lo;
    return g >= 0.5 ? hi - d * (1 - g) : lo + d * g;
  });
}

function isDarkLine(gray, box) {
  const [x0, y0, x1, y1] = box;
  const ya = Math.max(0, Math.trunc(y0)), yb = Math.min(gray.h, Math.trunc(y1) + 1);
  const xa = Math.max(0, Math.trunc(x0)), xb = Math.min(gray.w, Math.trunc(x1) + 1);
  if (yb <= ya || xb <= xa) return false;
  const [lo, med, hi] = percentiles(gray, xa, ya, xb, yb);
  return hi - med > 2 * (med - lo) + 8;
}

// rec_preproc.crop_line -> {data: Float32Array [H, W] ink, w, h}
function cropLine(gray, box, height, window, dark) {
  const padY = (window * (1 + 2 * PAD_Y) - 1) / 2;
  height *= window;
  const [x0, y0, x1, y1] = box;
  const h = Math.max(1.0, y1 - y0);
  const ix0 = Math.floor(x0 - PAD_X * h), iy0 = Math.floor(y0 - padY * h);
  const ix1 = Math.ceil(x1 + PAD_X * h), iy1 = Math.ceil(y1 + padY * h);
  const cw = Math.max(1, ix1 - ix0), ch = Math.max(1, iy1 - iy0);
  const sx0 = Math.max(0, ix0), sy0 = Math.max(0, iy0), sx1 = Math.min(gray.w, ix1), sy1 = Math.min(gray.h, iy1);
  const crop = img(cw, ch, new Uint8Array(cw * ch).fill(dark ? 0 : 255));
  for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) crop.data[(y - iy0) * cw + (x - ix0)] = gray.data[y * gray.w + x];
  const outW = Math.max(WIDTH_MULTIPLE, Math.min(4096, pyRound((cw * height) / ch)));
  const r = resize(crop, outW, height, ch > height ? "area" : "linear");
  const ink = new Float32Array(outW * height);
  for (let i = 0; i < ink.length; i++) {
    const v = Math.fround(r.data[i] / 255);
    ink[i] = dark ? v : Math.fround(1 - v);
  }
  return { data: ink, w: outW, h: height };
}

function padBatch(lines) {
  const H = lines[0].h;
  const Wm = Math.ceil(Math.max(...lines.map((l) => l.w)) / WIDTH_MULTIPLE) * WIDTH_MULTIPLE;
  const out = new Float32Array(lines.length * H * Wm);
  lines.forEach((l, b) => { for (let y = 0; y < H; y++) out.set(l.data.subarray(y * l.w, (y + 1) * l.w), (b * H + y) * Wm); });
  return { data: out, B: lines.length, H, W: Wm, widths: lines.map((l) => l.w) };
}

function widthBatches(widths, maxBatch = 64, maxRatio = 1.3, minWidth = 64, maxArea = 64 * 640) {
  const order = widths.map((w, i) => [w, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((p) => p[1]);
  const batches = [];
  for (const i of order) {
    const last = batches.at(-1);
    if (last && last.length < maxBatch && Math.max(widths[i], minWidth) <= maxRatio * Math.max(widths[last[0]], minWidth) &&
        (last.length + 1) * Math.max(widths[i], minWidth) <= maxArea) last.push(i);
    else batches.push([i]);
  }
  return batches;
}

// ------------------------------------------------------------------ detection decode

function decodeDet(det, thresh = 0.5, minArea = 2) {
  const { data, h, w } = det; // [h, w, 3]: core logit, top, bottom
  const mask = new Uint8Array(h * w);
  const prob = new Float32Array(h * w);
  for (let i = 0; i < h * w; i++) { prob[i] = 1 / (1 + Math.exp(-data[i * 3])); mask[i] = prob[i] > thresh ? 1 : 0; }
  const { n, lab, stats } = components(mask, w, h, 4);
  if (n <= 1) return [];
  const cnt = new Float64Array(n), sy0 = new Float64Array(n), sy1 = new Float64Array(n), ss = new Float64Array(n);
  for (let i = 0; i < h * w; i++) {
    const l = lab[i];
    if (l <= 0) continue;
    const ys = Math.fround((Math.floor(i / w) + 0.5) * OUT_STRIDE);
    cnt[l]++;
    sy0[l] += Math.fround(ys - data[i * 3 + 1]);
    sy1[l] += Math.fround(ys + data[i * 3 + 2]);
    ss[l] += prob[i];
  }
  const boxes = [];
  for (let i = 1; i < n; i++) {
    if (stats[i][4] < minArea) continue;
    const y0 = sy0[i] / Math.max(cnt[i], 1), y1 = sy1[i] / Math.max(cnt[i], 1);
    const lh = Math.max(1.0, y1 - y0);
    const ex = Math.min(CORE_X_SHRINK * lh, 0.5 * lh);
    boxes.push([stats[i][0] * OUT_STRIDE - ex, y0, (stats[i][0] + stats[i][2]) * OUT_STRIDE + ex, y1, ss[i] / Math.max(cnt[i], 1)].map(Math.fround));
  }
  return boxes;
}

// ------------------------------------------------------------------ the reader

export class Indra {
  // math: "off" (no math models are fetched), "auto" (the 90 KB line classifier is fetched with the
  // first page; the math reader, about 8 MB, only when the classifier flags a line) or "on" (both are
  // fetched now). A pack without the manifest's "math" key reads no math.
  static async load(base, { fetchBytes, log = () => {}, gpu = null, math = "off" } = {}) {
    const url = new URL(base, location.href);
    const fb = fetchBytes ?? (async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.arrayBuffer(); });
    const json = async (f) => JSON.parse(new TextDecoder().decode(await fb(new URL(f, url).href)));
    const t0 = now();
    const man = await json("manifest.json");
    const o = new Indra();
    o.base = url;
    o.man = man;
    o.fetchBytes = fb;
    o.log = log;
    o.gpu = gpu ?? (await Gpu.create());
    setExceptions(await json("uexc.json"));
    const core = ["det", "rec", "order", "orient", "script"].filter((m) => man.models[m]);
    const models = await Promise.all(core.map((m) => loadModel(url, man, m, fb)));
    const by = Object.fromEntries(core.map((m, i) => [m, models[i]]));
    o.bytes = models.reduce((s, m) => s + m.bytes, 0);
    o.det = new ConvNet(o.gpu, by.det);
    o.deskew = new Deskew(o.gpu);
    o.crops = new GpuCrops(o.gpu);
    o.rec = new Recognizer(o.gpu, by.rec);
    o.order = by.order ? new OrderNet(by.order) : null;
    o.gpuOrder = by.order ? new GpuOrderNet(o.gpu, by.order) : null;
    o.orient = by.orient ? new ConvNet(o.gpu, by.orient) : null;
    o.script = by.script ? new ConvNet(o.gpu, by.script) : null;
    o.vocab = new Vocab(await json("vocab.json"));
    o.scriptGroups = man.script_groups ?? GROUPS;
    o.groupNames = Object.keys(man.models).filter((m) => m.startsWith("rec_")).map((m) => m.slice(4));
    o.groups = new Map(); // name -> Promise<{rec, vocab, lm}>
    o.lms = new Map(); // "base" | group -> {lm, alpha, beta, gate}
    o.lmFactory = man.lm ? lmFactory() : null; // n-gram tables, fetched on first use
    o.height = man.rec_height;
    o.window = man.rec_window ?? 1;
    o.longSide = man.det_long_side;
    o.loadMs = now() - t0;
    o.mathParts = new Map(); // "mathcls" | "math" -> Promise<ConvNet | MathNet>
    o.setMath(math);
    log(`models loaded: ${core.join(", ")} (${(o.bytes / 1e6).toFixed(2)} MB decoded weights file) in ${o.loadMs.toFixed(0)} ms`);
    return o;
  }

  // switch the math mode ("off", "auto", "on"); "on" starts fetching the math models now
  setMath(mode) {
    this.mathMode = this.man.math ? mode : "off";
    if (this.mathMode === "on") { this.mathPart("mathcls"); this.mathPart("math"); }
  }

  mathPart(name) {
    if (!this.mathParts.has(name)) {
      this.mathParts.set(name, (async () => {
        const t0 = now();
        const m = await loadModel(this.base, { models: this.man.math.models }, name, this.fetchBytes);
        const net = name === "math" ? new MathNet(this.gpu, m) : new ConvNet(this.gpu, m);
        this.log(`loaded the math ${name === "math" ? "reader" : "line classifier"} (${(m.bytes / 1e6).toFixed(2)} MB) in ${(now() - t0).toFixed(0)} ms`);
        return net;
      })());
      this.mathParts.get(name).catch(() => this.mathParts.delete(name));
    }
    return this.mathParts.get(name);
  }

  async group(name) {
    if (!this.groups.has(name)) {
      this.groups.set(name, (async () => {
        const t0 = now();
        const m = await loadModel(this.base, this.man, `rec_${name}`, this.fetchBytes);
        const chars = JSON.parse(new TextDecoder().decode(await this.fetchBytes(new URL(`vocab_${name}.json`, this.base).href)));
        this.log(`loaded the ${name} recognizer (${(m.bytes / 1e6).toFixed(2)} MB) in ${(now() - t0).toFixed(0)} ms`);
        return { rec: new Recognizer(this.gpu, m), vocab: new Vocab(chars), name };
      })());
    }
    return this.groups.get(name);
  }

  // ---------------------------------------------------------------- one page

  // One page. However the page ends, the finally leaves the GPU in a state the next page can start from:
  // a pass left open by a throw is dropped (abort), the page's crop tables and image buffer are destroyed,
  // and the temporaries pool is trimmed to the Gpu's poolLimit. Every pass is submitted by the time
  // the finally runs, or aborted, so none of these destroys a buffer a submitted command still needs.
  async read(gray, opts = {}) {
    try {
      return await this.readPage(gray, opts);
    } finally {
      this.gpu.abort();
      this.crops.release();
      this.crops.dropPage();
      this.gpu.trim();
    }
  }

  async readPage(gray, { turn = true } = {}) {
    const t = {};
    let t0 = now();
    const small = await preview(gray, PREVIEW_SIDE, this.rs);
    const a = await this.skew(small);
    let k = 0;
    if (turn && this.orient) {
      const p = await this.orientationProbs(Math.abs(a) >= DESKEW_MIN ? await this.rotate(small, a) : small);
      k = p.indexOf(Math.max(...p));
      if (!(p[k] > ORIENT_MIN)) k = 0;
    }
    t.orient_ms = now() - t0;
    t0 = now();
    const [g2, k2, skew] = await this.turnPage(gray, k, a, small);
    t.orient_ms += now() - t0;
    t0 = now();
    const boxes = await this.detect(g2);
    // the detector's temporaries (up to 176 MB pooled at 1024 px, 703 MB at 2048) are not what the
    // recognizer asks for: give them back before it allocates its own
    this.gpu.trim();
    t.det_ms = now() - t0;
    t0 = now();
    const vertical = k2 === VERTICAL;
    this.rt = { crop_ms: 0, script_ms: 0, batch_ms: 0, net_ms: 0, lm_ms: 0 };
    const rec = await this.recognize(g2, boxes, vertical);
    t.rec_ms = now() - t0;
    Object.assign(t, this.rt);
    const page = await this.assemble([g2.w, g2.h], boxes, rec, t, vertical);
    page.rotation = vertical ? 0 : 90 * k2;
    page.skew = pyRound(skew * 100) / 100;
    page.vertical = vertical;
    if (skew) {
      for (const ln of page.lines) ln.box = unrotateBox(ln.box, skew, g2.w, g2.h);
      for (const b of page.blocks) b.bbox = unrotateBox(b.bbox, skew, g2.w, g2.h);
    }
    if (vertical) {
      const W = g2.h;
      const back = (b) => [W - b[3], b[0], W - b[1], b[2]];
      for (const ln of page.lines) ln.box = back(ln.box);
      for (const b of page.blocks) b.bbox = back(b.bbox);
    }
    page.size = [g2.w, g2.h];
    return page;
  }

  async orientationProbs(gray) {
    const x = await orientInput(gray, ORIENT_SIDE, this.rs);
    return (await this.orient.classify(x, 1, ORIENT_SIDE, ORIENT_SIDE))[0];
  }

  // the deskew's angle search and rotation run on the GPU unless this.cpuDeskew
  skew(gray) { return estimateSkew(gray, 800, this.cpuDeskew ? null : (ink, angles) => this.deskew.sharpness(ink, angles), this.rs); }
  // the page's downscales: area decimation on the GPU, anything else (and cpuDeskew) on the CPU
  get rs() {
    return (g, w, h, interp) => (!this.cpuDeskew && isAreaDecimate(g, w, h, interp) ? this.deskew.area(g, w, h) : resize(g, w, h, interp));
  }
  rotate(gray, deg) { return this.cpuDeskew ? rotatePage(gray, deg) : this.deskew.rotate(gray, deg); }

  async turnPage(gray, k, a, small) {
    const q = k === VERTICAL ? 1 : -k;
    if (k === VERTICAL) gray = rot90(gray, 1);
    else if (k) gray = rot90(gray, -k);
    if (k === 1 || k === 3 || k === VERTICAL) a = await this.skew(small ? rot90(small, q) : gray);
    if (Math.abs(a) >= DESKEW_MIN) gray = await this.rotate(gray, a);
    else a = 0.0;
    return [gray, k, a];
  }

  async detectAt(gray, longSide) {
    const scale = longSide / Math.max(gray.h, gray.w);
    const nh = Math.max(1, pyRound(gray.h * scale)), nw = Math.max(1, pyRound(gray.w * scale));
    const g = nh !== gray.h || nw !== gray.w ? await this.rs(gray, nw, nh, scale < 1 ? "area" : "linear") : gray;
    const ph = Math.ceil(nh / 32) * 32, pw = Math.ceil(nw / 32) * 32;
    const x = new Float32Array(ph * pw);
    for (let y = 0; y < nh; y++) for (let xx = 0; xx < nw; xx++) x[y * pw + xx] = Math.fround(1 - Math.fround(g.data[y * nw + xx] / 255));
    const out = await this.det.det(x, ph, pw);
    return [decodeDet(out), scale];
  }

  async detect(gray) {
    let [boxes, s] = await this.detectAt(gray, this.longSide);
    if (boxes.length >= 8) {
      const medH = median(boxes.map((b) => b[3] - b[1]));
      if (medH < ADAPTIVE_MIN_H) {
        const ls = Math.floor(Math.trunc(Math.min(ADAPTIVE_MAX_SIDE, (this.longSide * ADAPTIVE_TARGET_H) / Math.max(medH, 1.0))) / 32) * 32;
        if (ls > this.longSide) [boxes, s] = await this.detectAt(gray, ls);
      }
    }
    return boxes.map((b) => {
      const c = b.slice();
      for (let j = 0; j < 4; j++) c[j] = Math.fround(c[j] / s);
      c[0] = Math.min(Math.max(c[0], 0), gray.w); c[2] = Math.min(Math.max(c[2], 0), gray.w);
      c[1] = Math.min(Math.max(c[1], 0), gray.h); c[3] = Math.min(Math.max(c[3], 0), gray.h);
      return c;
    });
  }

  // a batch whose pixels the GPU fills: {data: recorder, B, H, W, widths}
  gpuBatch(items) {
    const H = items[0].h;
    const Wm = Math.ceil(Math.max(...items.map((c) => c.w)) / WIDTH_MULTIPLE) * WIDTH_MULTIPLE;
    return { data: () => this.crops.record(items, H, Wm), B: items.length, H, W: Wm, widths: items.map((c) => c.w) };
  }

  async lineGroups(crops) {
    const names = crops.map(() => "base"), sure = crops.map(() => true);
    for (const idx of widthBatches(crops.map((c) => c.w))) {
      const b = crops[idx[0]].plan ? this.gpuBatch(idx.map((j) => crops[j])) : padBatch(idx.map((j) => crops[j]));
      const p = await this.script.classify(b.data, b.B, b.H, b.W, b.widths);
      this.crops.release();
      idx.forEach((j, k) => {
        const pk = p[k];
        let am = 0;
        for (let c = 1; c < pk.length; c++) if (pk[c] > pk[am]) am = c;
        const g = this.scriptGroups[am];
        names[j] = this.groupNames.includes(g) ? g : "base";
        sure[j] = pk[am] > ROUTE_SURE;
      });
    }
    return [names, sure];
  }

  async recognize(gray, boxes, vertical = false) {
    if (!boxes.length) return [];
    const dark = this.window > 1 ? boxes.map((b) => isDarkLine(gray, b)) : boxes.map(() => null);
    const darkOf = (j) => (dark[j] === null ? isDarkLine(gray, boxes[j]) : dark[j]);
    let tc = now();
    // crops: on the GPU straight into each batch (plans only on the CPU), or on the CPU
    const gpuCrops = !this.cpuCrops;
    let crops, tall;
    if (gpuCrops) {
      this.crops.setPage(gray);
      const darks = boxes.map((_, j) => darkOf(j));
      crops = boxes.map((b, j) => ({ plan: cropPlan(b, this.height, 1), dark: darks[j] }));
      crops.forEach((c) => { c.w = c.plan.outW; c.h = c.plan.H; });
      tall = this.window > 1 ? boxes.map((b, j) => { const plan = cropPlan(b, this.height, this.window); return { plan, dark: darks[j], w: plan.outW, h: plan.H }; }) : crops;
    } else {
      crops = boxes.map((b, j) => cropLine(gray, b, this.height, 1, darkOf(j)));
      tall = this.window > 1 ? boxes.map((b, j) => cropLine(gray, b, this.height, this.window, dark[j])) : crops;
    }
    this.rt.crop_ms += now() - tc;
    const out = crops.map(() => ["", 0.0, []]);
    let plan = [{ name: "base", sel: crops.map((_, j) => j), asChars: false }];
    if (vertical && this.groupNames.includes("cjk")) plan = [{ name: "cjk", sel: crops.map((_, j) => j), asChars: true }];
    else if (this.script) {
      tc = now();
      const [names, sure] = await this.lineGroups(crops);
      this.rt.script_ms += now() - tc;
      plan = [{ name: "base", sel: names.map((g, j) => (g === "base" || !sure[j] ? j : -1)).filter((j) => j >= 0), asChars: false }];
      for (const g of this.groupNames) plan.push({ name: g, sel: names.map((n, j) => (n === g ? j : -1)).filter((j) => j >= 0), asChars: true });
    }
    const bestConf = crops.map(() => -1.0);
    for (const { name, sel, asChars } of plan) {
      if (!sel.length) continue;
      const grp = name === "base" ? { rec: this.rec, vocab: this.vocab } : await this.group(name);
      const lm = await this.lmFor(name);
      const parts = widthBatches(sel.map((j) => crops[j].w)).map((part) => part.map((i) => sel[i]));
      const src = name === "base" ? tall : crops;
      tc = now();
      const bs = parts.map((idx) => (src[idx[0]].plan ? this.gpuBatch(idx.map((j) => src[j])) : padBatch(idx.map((j) => src[j]))));
      this.rt.batch_ms += now() - tc;
      tc = now();
      const rows = (buf, B, Hx, h, W, r0) => this.crops.rows(buf, B, Hx, h, W, r0);
      const rs = await grp.rec.runMany(bs.map((b) => ({ data: b.data, B: b.B, H: b.H, W: b.W, widths: b.widths, rows })));
      this.crops.release();
      this.rt.net_ms += now() - tc;
      for (let q = 0; q < parts.length; q++) {
        const idx = parts[q], b = bs[q], r = rs[q];
        const T = r.T, stride = b.W / Math.max(T, 1);
        idx.forEach((j, k) => {
          const n = r.lengths[k];
          const seq = [], pm = [];
          for (let t = 0; t < n; t++) { const o = (k * T + t) * 19; seq.push(r.out[o]); pm.push(r.out[o + 1]); }
          let t = [], ids = [], cs = 0;
          for (let i = 0; i < n; i++) if (seq[i] !== 0 && (i === 0 || seq[i] !== seq[i - 1])) { t.push(i); ids.push(seq[i]); cs += pm[i]; }
          // numpy mean of float32: pairwise summation in float32; a float64 sum differs in the last bits only
          const conf = t.length ? Math.fround(cs / t.length) : 0.0;
          const [x0, , x1] = boxes[j];
          const y0 = boxes[j][1], y1 = boxes[j][3];
          const h = Math.max(1.0, y1 - y0);
          const ix0 = Math.floor(x0 - PAD_X * h);
          const cw = Math.ceil(x1 + PAD_X * h) - ix0;
          const f = cw / crops[j].w;
          if (lm && MIN_CONF <= conf && conf < lm.gate) {
            const sl = (o, m) => { const a = new Float32Array(n * m); for (let s = 0; s < n; s++) for (let q = 0; q < m; q++) a[s * m + q] = r.out[(k * T + s) * 19 + o + q]; return a; };
            const tl = now();
            [ids, t] = lm.search(sl(2, 1), sl(3, 8), sl(11, 8), n);
            this.rt.lm_ms += now() - tl;
          }
          const xs = t.map((s) => ix0 + (s + 0.5) * stride * f);
          const toks = asChars ? ids.map((id, q) => [grp.vocab.chars[id - 1], xs[q]]) : ids.map((id, q) => [id, xs[q]]);
          if (conf <= bestConf[j]) return;
          bestConf[j] = conf;
          out[j] = conf >= MIN_CONF ? [grp.vocab.decode(ids), conf, toks] : ["", conf, []];
        });
      }
    }
    if (this.mathMode !== "off" && crops.length) await this.readMath(gray, boxes, crops, darkOf, out);
    // every pass that bound the page's image has been submitted: free it now, not when the next page's setPage runs
    this.crops.dropPage();
    return out;
  }

  // Math (indra-ocr pipeline.recognize with math=True): the classifier on the recognizer's crops;
  // the lines it flags are read again by the math reader from taller crops, and a confident
  // reading with math replaces the line, as one token that is never split.
  async readMath(gray, boxes, crops, darkOf, out) {
    let tc = now();
    const cls = await this.mathPart("mathcls");
    const sel = [];
    for (const idx of widthBatches(crops.map((c) => c.w))) {
      const b = crops[idx[0]].plan ? this.gpuBatch(idx.map((j) => crops[j])) : padBatch(idx.map((j) => crops[j]));
      const p = await cls.classify(b.data, b.B, b.H, b.W, b.widths);
      this.crops.release();
      idx.forEach((j, k) => { if (p[k][0] > MATH_MIN) sel.push(j); });
    }
    sel.sort((a, b) => a - b);
    this.rt.mathcls_ms = now() - tc;
    this.rt.math_lines = sel.length;
    if (!sel.length) return;
    tc = now();
    const net = await this.mathPart("math");
    this.rt.math_load_ms = now() - tc;
    tc = now();
    const H = net.height;
    const mc = sel.map((j) => {
      if (!crops[j].plan) return cropLine(gray, boxes[j], H, 1, darkOf(j));
      const plan = cropPlan(boxes[j], H, 1);
      return { plan, dark: crops[j].dark, w: plan.outW, h: plan.H };
    });
    let used = 0;
    for (const part of widthBatches(mc.map((c) => c.w), 64, 4.0, 64, MATH_AREA)) {
      const b = mc[part[0]].plan ? this.gpuBatch(part.map((k) => mc[k])) : padBatch(part.map((k) => mc[k]));
      const reads = await net.readBatch(b, this.rt);
      this.crops.release();
      part.forEach((k, q) => {
        const [text, conf] = reads[q];
        if (!text.includes("$") || !(conf >= MATH_MIN_CONF)) return;
        const j = sel[k];
        out[j] = [text, 1.0, [[text, Math.fround(boxes[j][0] + boxes[j][2]) / 2]]];
        used++;
      });
    }
    this.rt.math_used = used;
    this.rt.math_ms = now() - tc;
  }

  async lmFor(name) {
    if (!this.lmFactory || this.noLm) return null;
    return this.lmFactory(this, name);
  }

  // ---------------------------------------------------------------- lines -> page

  isSpace(tok) { return tok === " " || tok === this.vocab.index.get(" "); }

  decodeToks(toks) {
    if (toks.length && typeof toks[0][0] === "string") {
      let text = pySplit(toks.map((tk) => tk[0]).join("")).join(" ");
      if (toks[0].length === 2) {
        text = text.normalize("NFC");
        if (hasRtl(text)) text = flip(text, true, this.pageRtl || null);
      }
      return text;
    }
    return this.vocab.decode(toks.map((tk) => tk[0]));
  }

  splitLine(box, toks, gap, at = null) {
    const h = Math.max(1.0, box[3] - box[1]);
    const segs = [[]];
    let prev = null;
    const cuts = (at ?? []).slice().sort((a, b) => a - b);
    for (const tk of toks) {
      const x = tk[1];
      if (!this.isSpace(tk[0])) {
        if (prev !== null && (x - prev > gap * h || cuts.some((c) => prev < c && c < x))) segs.push([]);
        prev = x;
      }
      segs.at(-1).push(tk);
    }
    if (segs.length === 1) return [[box.slice(0, 4), this.decodeToks(toks), toks]];
    const out = [];
    for (const sg of segs) {
      const text = pyStrip(this.decodeToks(sg));
      const xs = sg.filter((tk) => !this.isSpace(tk[0])).map((tk) => tk[1]);
      if (text && xs.length) out.push([[Math.max(box[0], Math.min(...xs) - 0.35 * h), box[1], Math.min(box[2], Math.max(...xs) + 0.35 * h), box[3]], text, sg]);
    }
    return out;
  }

  gutterCuts(boxes, rec) {
    return boxes.map((b, i) => {
      const h = Math.max(1.0, b[3] - b[1]);
      const xs = rec[i][2].filter((tk) => !this.isSpace(tk[0])).map((tk) => tk[1]);
      const mine = [];
      for (let q = 0; q + 1 < xs.length; q++) {
        const a = xs[q], c = xs[q + 1];
        if (c - a <= GUTTER_GAP * h) continue;
        const gl = a + 0.35 * h, gr = c - 0.35 * h;
        let near = 0;
        boxes.forEach((o, j) => { if (j !== i && (Math.abs(o[2] - gl) < 0.5 * h || Math.abs(o[0] - gr) < 0.5 * h)) near++; });
        if (near >= GUTTER_EDGES) mine.push((a + c) / 2);
      }
      return mine;
    });
  }

  // the order model runs on the GPU unless this.cpuOrder
  async readingOrder(boxes, texts, wh) {
    if (boxes.length < 2 || !this.order) return [boxes.length ? orderXycut(boxes) : [], null];
    const f = lineFeatures(boxes, wh[0], wh[1], texts);
    const n = boxes.length;
    let t0 = now();
    const o = this.cpuOrder ? this.order.run(f, n) : await this.gpuOrder.run(f, n);
    this.rt.order_net_ms = now() - t0;
    t0 = now();
    const order = decodeBlocksOrder(o.a, o.same, boxes, o.cls, n);
    this.rt.order_decode_ms = now() - t0;
    return [order, { cls: o.cls, same: o.same }];
  }

  async assemble(wh, boxes, rec, t, vertical = false) {
    let t0 = now();
    const letters = rec.flatMap((r) => Array.from(r[0]).filter(isAlpha));
    const nRtl = letters.filter(isRtl).length;
    this.pageRtl = nRtl > letters.length - nRtl;
    const width = wh[0];
    const geo = (b) => (this.pageRtl ? [width - b[2], b[1], width - b[0], b[3]] : b);
    let nb = [], nrec = [];
    const cuts = boxes.length ? this.gutterCuts(boxes, rec) : [];
    boxes.forEach((b, i) => {
      for (const [bx, tx, tk] of this.splitLine(b, rec[i][2], SPLIT_GAP, cuts[i])) { nb.push(bx.map(Math.fround)); nrec.push([tx, rec[i][1], tk]); }
    });
    [nb, nrec] = tidyLines(nb, nrec, this.pageRtl, this.vocab.index.get(" "));
    boxes = nb;
    rec = nrec;
    const texts = rec.map((r) => r[0]);
    const gb = boxes.map(geo);
    let [order, layout] = await this.readingOrder(gb, texts, wh);
    if (vertical && layout) {
      const blocks = xycutBlocks(boxes);
      order = blocks.flat();
      const n = boxes.length;
      const same = new Float32Array(n * n).fill(-1);
      for (const b of blocks) for (const i of b) for (const j of b) same[i * n + j] = 1;
      const cls = Float32Array.from(layout.cls);
      for (const c of GRID_LABELS) { const k = BLOCK_CLASSES.indexOf(c); for (let i = 0; i < n; i++) cls[i * 10 + k] = -1e4; }
      layout = { cls, same };
    }
    t.order_ms = now() - t0;
    t.total_ms = Object.entries(t).filter(([k]) => k !== "total_ms").reduce((s, [, v]) => s + v, 0);
    // parts of order_ms, added after the total so they are not counted twice
    if (this.rt.order_net_ms !== undefined) { t.order_net_ms = this.rt.order_net_ms; t.order_decode_ms = this.rt.order_decode_ms; }
    const lines = order.map((i) => ({ box: boxes[i].slice(0, 4).map((v) => pyRound(v * 10) / 10), text: rec[i][0], conf: pyRound(rec[i][1] * 1e4) / 1e4 }));
    let md = null, blocks = [];
    if (layout) {
      const n = boxes.length;
      blocks = pageBlocks(gb, texts, order, layout.cls, layout.same, n);
      for (const b of blocks) b.bbox = geo(b.bbox).map((v) => pyRound(v * 10) / 10);
      const cells = new Map(boxes.map((b, i) => [i, this.splitLine(b, rec[i][2], CELL_GAP).map(([bx, tx]) => [geo(bx), tx])]));
      md = pageMarkdown(gb, texts, order, layout.cls, layout.same, n, { keepFurniture: this.furniture ?? true, cells });
    } else if (boxes.length < 2) md = texts.join("\n");
    return { lines, markdown: md, blocks, timings: t, note: vertical ? "order=xycut" : "order=model", text: lines.map((l) => l.text).join("\n") };
  }
}

// ------------------------------------------------------------------ pipeline.tidy_lines

const LEADER = new Set(Array.from(".·…‥_-–—=")), DASHES = new Set(Array.from("-–—")), BULLETS = new Set(Array.from("•◦▪▫●○■□‣⁃∙*"));
const ENUMERATOR = /^(?:(\d{1,3}|[A-Za-z])[.)]|\((\d{1,3}|[A-Za-z]|[ivxlcIVXLC]{1,5})\))$/u;
const MARKER_GAP = 2.5;

function tidyLines(boxes, rec, rtl = false, space = undefined) {
  const keep = rec.map(() => true);
  rec = rec.slice();
  boxes = boxes.map((b) => b.slice());
  const h = boxes.map((b) => b[3] - b[1]), w = boxes.map((b) => b[2] - b[0]);
  rec.forEach(([text], i) => {
    const core = Array.from(text.replace(/ /g, ""));
    if (core.length && core.every((c) => LEADER.has(c))) {
      const wide = w[i] >= 3 * h[i];
      if (core.length >= 3 || wide || !core.some((c) => DASHES.has(c))) keep[i] = false;
    }
  });
  rec.forEach(([text, , toks], i) => {
    const t = pyStrip(text);
    if (!keep[i] || !(BULLETS.has(t) || ENUMERATOR.test(t))) return;
    let best = null, bestGap = null;
    for (let j = 0; j < rec.length; j++) {
      if (j === i || !keep[j] || !pyStrip(rec[j][0])) continue;
      const ov = Math.min(boxes[i][3], boxes[j][3]) - Math.max(boxes[i][1], boxes[j][1]);
      if (ov < 0.5 * Math.min(h[i], h[j])) continue;
      const gap = rtl ? boxes[i][0] - boxes[j][2] : boxes[j][0] - boxes[i][2];
      if (-0.3 * h[i] <= gap && gap <= MARKER_GAP * Math.max(h[i], h[j]) && (bestGap === null || gap < bestGap)) { best = j; bestGap = gap; }
    }
    if (best === null) return;
    let [tj, cj, kj] = rec[best];
    const chars = kj.length > 0 && typeof kj[0][0] === "string";
    const sp = chars ? " " : space;
    if (!rtl && toks.length && kj.length && sp !== undefined && sp !== null) {
      if ((typeof toks[0][0] === "string") === chars) {
        const x = (boxes[i][2] + boxes[best][0]) / 2;
        kj = [...toks, [sp, x, ...toks.at(-1).slice(2)], ...kj];
      }
    }
    rec[best] = [`${t} ${pyStrip(tj)}`, cj, kj];
    boxes[best] = [Math.min(boxes[i][0], boxes[best][0]), Math.min(boxes[i][1], boxes[best][1]), Math.max(boxes[i][2], boxes[best][2]), Math.max(boxes[i][3], boxes[best][3])];
    keep[i] = false;
  });
  const idx = keep.map((k, i) => (k ? i : -1)).filter((i) => i >= 0);
  return [idx.map((i) => boxes[i]), idx.map((i) => rec[i])];
}
