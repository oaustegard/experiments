// Indra Tiny in the browser: indra-ocr 1.3.1's OCR path (pipeline.py with OrtOCR's defaults, which is all
// the tiny model set runs: no language model, no script groups, no math) around six ONNX models that run on
// webgpu-kit's ONNX executor (webgpu-kit/onnx/gpu.js, WGSL kernels written for these models), or on its CPU
// executor (webgpu-kit/onnx/graph.js) without WebGPU.
//
//   const ocr = await IndraTiny.load("models/");
//   const page = await ocr.read({ w, h, data });   // 8-bit grayscale page
//   page.markdown, page.lines [{box, text, conf}], page.blocks
//
// Geometry helpers (deskew, crops, detection decode, line splitting) are indra-browser's port of 1.1.2,
// with 1.3.1's changes: a 3/16 coarse skew thumbnail, read_turn / read_half_turn for unsure
// orientations, tiled detection of large pages, a 32 px minimum batch width, line thumbnails for
// the order model, and tables from tsr_split + tsr_rel with the false-table verifier.

import { Graph } from "./webgpu-kit/onnx/graph.js";
import { Gpu, GpuGraph } from "./webgpu-kit/onnx/gpu.js";
import { ImageOps, inverseAffine } from "./webgpu-kit/image.js";
import { components, img, pyRound, resize, rot90, rotationMatrix, warpAffine } from "./imgproc.js";
import { BLOCK_CLASSES, GRID_LABELS, TABLE, clsArgmax, decodeBlocksOrder, lineFeatures, median, orderXycut, pageBlocks, pageMarkdown, splitBlocks, xycutBlocks } from "./layout.js";
import { Vocab, flip, hasRtl, pySplit, pyStrip } from "./text.js";
import { isAlpha, isRtl, setExceptions } from "./uprops.js";
import { TableVerifier, readTable } from "./tables.js";

const ADAPTIVE_MIN_H = 9.0, ADAPTIVE_TARGET_H = 12.0, ADAPTIVE_MAX_SIDE = 2048;
const TILE_MIN_SIDE = 4096, TILE_SCALE = 0.75, TILE = 1024, TILE_OVERLAP = 128, TILE_REGION_P = 0.15;
const SPLIT_GAP = 3.0, CELL_GAP = 1.8, GUTTER_GAP = 1.6, GUTTER_EDGES = 3;
const ORIENT_SIDE = 768, ORIENT_MIN = 0.95, VERTICAL = 4, SIDEWAYS_MASS = 0.8, SIDEWAYS_LINES = 8;
const MIN_CONF = 0.5;
const DESKEW_MAX = 45.0, DESKEW_MIN = 0.3, PREVIEW_SIDE = 1600;
const PAD_X = 0.3, PAD_Y = 0.2, WIDTH_MULTIPLE = 8, MIN_BATCH_WIDTH = 32;
const CORE_X_SHRINK = 0.15, OUT_STRIDE = 2;
const MODELS = ["det", "rec", "orient", "order", "tsr_split", "tsr_rel"];

const now = () => performance.now();
const f32 = Math.fround;

// ------------------------------------------------------------------ page geometry

function shrinkTo(gray, side) {
  const s = side / Math.max(gray.h, gray.w);
  return resize(gray, Math.max(1, pyRound(gray.w * s)), Math.max(1, pyRound(gray.h * s)), "area");
}

// Each of preview, estimateSkew and rotatePage runs in JS, or on the GPU when given `ops` (webgpu-kit's
// ImageOps), with the same arithmetic.
export async function preview(gray, side = PREVIEW_SIDE, ops = null) {
  return side / Math.max(gray.h, gray.w) >= 1 ? gray : shrink(gray, side, ops);
}

async function shrink(gray, side, ops) {
  const s = side / Math.max(gray.h, gray.w);
  if (!ops || s >= 1) return shrinkTo(gray, side);
  const page = ops.load(gray), t = gpuShrink(ops, page, side);
  try { return await ops.read(t); } finally { ops.free(page, t); }
}

function gpuShrink(ops, page, side) {
  const s = side / Math.max(page.h, page.w);
  return ops.areaDown(page, Math.max(1, pyRound(page.w * s)), Math.max(1, pyRound(page.h * s)));
}

// The ink thumbnail (255 - gray) of `gray` at each side: { w, h, rows(angles) }, where rows gives the row
// sums of the thumbnail turned by each angle, border 0. On the GPU all angles go in one dispatch.
function inkThumbs(gray, sides, ops) {
  if (!ops) {
    const thumbs = sides.map((side) => {
      const ink = shrinkTo(gray, side);
      for (let i = 0; i < ink.data.length; i++) ink.data[i] = 255 - ink.data[i];
      return { w: ink.w, h: ink.h, rows: async (angles) => angles.map((a) => rowSums(warpAffine(ink, turn(ink, a), ink.w, ink.h, 0))) };
    });
    return { thumbs, free() {} };
  }
  const small = Math.max(gray.w, gray.h);
  const page = ops.load(gray);
  const ims = sides.map((side) => (side < small ? gpuShrink(ops, page, side) : ops.load(shrinkTo(gray, side))));
  const thumbs = ims.map((im) => ({
    w: im.w, h: im.h,
    async rows(angles) {
      const r = await ops.warpRowSums(im, angles.map((a) => inverseAffine(turn(im, a))), { invert: true });
      return angles.map((_, i) => r.subarray(i * im.h, (i + 1) * im.h));
    },
  }));
  return { thumbs, free: () => ops.free(page, ...ims) };
}

const turn = (im, deg) => rotationMatrix(im.w / 2, im.h / 2, deg, 1);

function rowSums(im) {
  const out = new Uint32Array(im.h);
  for (let y = 0; y < im.h; y++) {
    let s = 0;
    for (let x = 0; x < im.w; x++) s += im.data[y * im.w + x];
    out[y] = s;
  }
  return out;
}

function sharpness(rows) {
  let s = 0;
  for (let y = 1; y < rows.length; y++) s += (rows[y] - rows[y - 1]) ** 2;
  return s;
}

// np.arange: n = ceil((stop - start) / step), values start + i * ((start + step) - start)
const arange = (a, b, st) => { const out = []; const n = Math.ceil((b - a) / st), d = (a + st) - a; for (let i = 0; i < n; i++) out.push(a + i * d); return out; };

// pipeline.estimate_skew
export async function estimateSkew(gray, side = 800, ops = null) {
  const { thumbs: [fine, coarse], free } = inkThumbs(gray, [side, Math.floor((side * 3) / 16)], ops);
  try {
    const grid = arange(-DESKEW_MAX, DESKEW_MAX + 1e-6, 2.0);
    const scores = (await coarse.rows(grid)).map(sharpness);
    const top = scores.map((s, i) => [s, i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(-2).map((p) => grid[p[1]]);
    const starts = [...new Set([0.0, ...top])];
    const near = starts.flatMap((a0) => arange(a0 - 2.0, a0 + 2.0 + 1e-6, 0.5));
    const uniq = [...new Set(near)];
    const rows = await fine.rows(uniq);
    // too little ink to measure: the row sums at angle 0, which is always in `near`, add up to the page's ink
    if (rows[uniq.indexOf(0)].reduce((s, v) => s + v, 0) / (fine.w * fine.h) < 0.003 * 255) return 0.0;
    const seen = new Map(uniq.map((a, i) => [a, sharpness(rows[i])]));
    let a1 = near[0];
    for (const a of near) if (seen.get(a) > seen.get(a1)) a1 = a;
    const last = arange(a1 - 0.5, a1 + 0.5 + 1e-6, 0.1);
    const lv = (await fine.rows(last)).map(sharpness);
    let best = last[0], bv = -Infinity;
    last.forEach((a, i) => { if (lv[i] > bv) { bv = lv[i]; best = a; } });
    return best;
  } finally { free(); }
}

export async function rotatePage(gray, deg, ops = null) {
  if (!ops) return warpAffine(gray, turn(gray, deg), gray.w, gray.h, "replicate");
  const page = ops.load(gray), t = ops.warp(page, inverseAffine(turn(gray, deg)), { border: "replicate" });
  try { return await ops.read(t); } finally { ops.free(page, t); }
}

function unrotateBox(box, deg, w, h) {
  const M = rotationMatrix(w / 2, h / 2, -deg, 1);
  const [x0, y0, x1, y1] = box;
  const xs = [], ys = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) { xs.push(M[0] * x + M[1] * y + M[2]); ys.push(M[3] * x + M[4] * y + M[5]); }
  const cl = (v, hi) => Math.min(Math.max(v, 0), hi);
  return [cl(Math.min(...xs), w), cl(Math.min(...ys), h), cl(Math.max(...xs), w), cl(Math.max(...ys), h)].map((v) => pyRound(v * 10) / 10);
}

async function orientInput(gray, side = ORIENT_SIDE, ops = null) {
  const small = await shrink(gray, side, ops);
  const out = new Float32Array(side * side);
  for (let y = 0; y < small.h; y++) for (let x = 0; x < small.w; x++) out[y * side + x] = f32(1 - f32(small.data[y * small.w + x] / 255));
  return out;
}

// pipeline.line_thumbs: [N, 1, th, tw] ink thumbnails of line boxes, a quarter line height of context
function lineThumbs(gray, boxes, th, tw, interp, ctx = 0.25) {
  const out = new Float32Array(boxes.length * th * tw);
  boxes.forEach((b, i) => {
    const [x0, y0, x1, y1] = b;
    const h = Math.max(2.0, y1 - y0);
    const a = Math.trunc(Math.max(0, y0 - ctx * h)), z = Math.trunc(Math.min(gray.h, y1 + ctx * h));
    const c = Math.trunc(Math.max(0, x0)), d = Math.trunc(Math.min(gray.w, x1));
    if (z - a < 2 || d - c < 1) return;
    const crop = img(d - c, z - a);
    for (let y = a; y < z; y++) crop.data.set(gray.data.subarray(y * gray.w + c, y * gray.w + d), (y - a) * (d - c));
    const w = Math.max(1, Math.min(tw, pyRound((crop.w * th) / crop.h)));
    const r = resize(crop, w, th, interp);
    for (let y = 0; y < th; y++) for (let x = 0; x < w; x++) out[(i * th + y) * tw + x] = (255 - r.data[y * w + x]) / 255;
  });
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

// rec_preproc.crop_line's rectangle and output width
function cropGeom(box, height, window) {
  const padY = (window * (1 + 2 * PAD_Y) - 1) / 2;
  const H = height * window;
  const [x0, y0, x1, y1] = box;
  const h = Math.max(1.0, y1 - y0);
  const ix0 = Math.floor(x0 - PAD_X * h), iy0 = Math.floor(y0 - padY * h);
  const ix1 = Math.ceil(x1 + PAD_X * h), iy1 = Math.ceil(y1 + padY * h);
  const cw = Math.max(1, ix1 - ix0), ch = Math.max(1, iy1 - iy0);
  return { ix0, iy0, ix1, iy1, cw, ch, H, outW: Math.max(WIDTH_MULTIPLE, Math.min(4096, pyRound((cw * H) / ch))) };
}

// rec_preproc.crop_line -> {data: Float32Array [H, W] ink, w, h}
function cropLine(gray, box, height, window, dark) {
  const { ix0, iy0, ix1, iy1, cw, ch, H, outW } = cropGeom(box, height, window);
  const sx0 = Math.max(0, ix0), sy0 = Math.max(0, iy0), sx1 = Math.min(gray.w, ix1), sy1 = Math.min(gray.h, iy1);
  const crop = img(cw, ch, new Uint8Array(cw * ch).fill(dark ? 0 : 255));
  for (let y = sy0; y < sy1; y++) for (let x = sx0; x < sx1; x++) crop.data[(y - iy0) * cw + (x - ix0)] = gray.data[y * gray.w + x];
  const r = resize(crop, outW, H, ch > H ? "area" : "linear");
  const ink = new Float32Array(outW * H);
  for (let i = 0; i < ink.length; i++) {
    const v = f32(r.data[i] / 255);
    ink[i] = dark ? v : f32(1 - v);
  }
  return { data: ink, w: outW, h: H };
}

function padBatch(lines) {
  const H = lines[0].h;
  const Wm = Math.ceil(Math.max(MIN_BATCH_WIDTH, ...lines.map((l) => l.w)) / WIDTH_MULTIPLE) * WIDTH_MULTIPLE;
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

// ------------------------------------------------------------------ detection

// page_to_input: the ink map at long side `longSide`, padded to a multiple of 32
function pageToInput(gray, longSide) {
  const scale = longSide / Math.max(gray.h, gray.w);
  const nh = Math.max(1, pyRound(gray.h * scale)), nw = Math.max(1, pyRound(gray.w * scale));
  const g = nh !== gray.h || nw !== gray.w ? resize(gray, nw, nh, scale < 1 ? "area" : "linear") : gray;
  const ph = Math.ceil(nh / 32) * 32, pw = Math.ceil(nw / 32) * 32;
  const x = new Float32Array(ph * pw);
  for (let y = 0; y < nh; y++) for (let xx = 0; xx < nw; xx++) x[y * pw + xx] = f32(1 - f32(g.data[y * nw + xx] / 255));
  return { x, ph, pw, scale };
}

// det_post.decode on [3, h, w] (core logit, top, bottom) -> [[x0, y0, x1, y1, score]] in input px
function decodeDet(data, h, w, thresh = 0.5, minArea = 2) {
  const hw = h * w;
  const mask = new Uint8Array(hw), prob = new Float32Array(hw);
  for (let i = 0; i < hw; i++) { prob[i] = 1 / (1 + Math.exp(-data[i])); mask[i] = prob[i] > thresh ? 1 : 0; }
  const { n, lab, stats } = components(mask, w, h, 4);
  if (n <= 1) return [];
  const cnt = new Float64Array(n), sy0 = new Float64Array(n), sy1 = new Float64Array(n), ss = new Float64Array(n);
  for (let i = 0; i < hw; i++) {
    const l = lab[i];
    if (l <= 0) continue;
    const ys = f32((Math.floor(i / w) + 0.5) * OUT_STRIDE);
    cnt[l]++;
    sy0[l] += f32(ys - data[hw + i]);
    sy1[l] += f32(ys + data[2 * hw + i]);
    ss[l] += prob[i];
  }
  const boxes = [];
  for (let i = 1; i < n; i++) {
    if (stats[i][4] < minArea) continue;
    const y0 = sy0[i] / Math.max(cnt[i], 1), y1 = sy1[i] / Math.max(cnt[i], 1);
    const lh = Math.max(1.0, y1 - y0);
    const ex = Math.min(CORE_X_SHRINK * lh, 0.5 * lh);
    boxes.push([stats[i][0] * OUT_STRIDE - ex, y0, (stats[i][0] + stats[i][2]) * OUT_STRIDE + ex, y1, ss[i] / Math.max(cnt[i], 1)].map(f32));
  }
  return boxes;
}

function dilate5(mask, w, h) {
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let dy = -2; dy <= 2 && !v; dy++) for (let dx = -2; dx <= 2; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < h && xx >= 0 && xx < w && mask[yy * w + xx]) { v = 1; break; }
    }
    out[y * w + x] = v;
  }
  return out;
}

const longestFirst = (bx) => bx.map((b, i) => [b[2] - b[0], i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).slice(0, SIDEWAYS_LINES).map((p) => bx[p[1]]);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

// ------------------------------------------------------------------ the networks

class Net {
  // uploadFeeds: false keeps the executor's placement as it was when the parity results were taken
  constructor(graph, gpu) { this.g = graph; this.gg = gpu ? new GpuGraph(gpu, graph, { uploadFeeds: false }) : null; }
  run(feeds, want) { return this.gg ? this.gg.run(feeds, want) : Promise.resolve(this.g.run(feeds, want)); }
}
const F = (dims, data) => ({ dtype: "f32", dims, data });

// ------------------------------------------------------------------ the reader

export class IndraTiny {
  // backend: "gpu" (WebGPU, the default when the browser has it) or "cpu" (onnx/graph.js, slow but anywhere).
  // After loading on "gpu", setting `ops` to null moves the preview, skew search and rotation back to JS.
  static async load(base, { fetchBytes, log = () => {}, backend = null, device = null, furniture = false } = {}) {
    const url = new URL(base, typeof location !== "undefined" ? location.href : undefined);
    const fb = fetchBytes ?? (async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`); return r.arrayBuffer(); });
    const json = async (f) => JSON.parse(new TextDecoder().decode(await fb(new URL(f, url).href)));
    const t0 = now();
    const o = new IndraTiny();
    o.ops = null;
    o.log = log;
    o.furniture = furniture;
    if (!backend) backend = typeof navigator !== "undefined" && navigator.gpu ? "gpu" : "cpu";
    let gpu = null;
    if (backend === "gpu") {
      if (!device) {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter) throw new Error("WebGPU: no adapter");
        const info = adapter.info ?? {};
        o.gpuLabel = [info.vendor, info.architecture, info.description].filter(Boolean).join(" ");
        device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
      }
      gpu = new Gpu(device);
      o.ops = new ImageOps(device);
    }
    o.backend = backend;
    const [meta, verify, uexc, ...bytes] = await Promise.all([json("meta.json"), json("table_verify.json"), json("uexc.json"), ...MODELS.map((m) => fb(new URL(`${m}.onnx`, url).href))]);
    setExceptions(uexc);
    o.bytes = bytes.reduce((s, b) => s + b.byteLength, 0);
    const graphs = Object.fromEntries(MODELS.map((m, i) => [m, Graph.fromBytes(new Uint8Array(bytes[i]))]));
    // rec: the peak probability per frame (pipeline's peak_prob) on the device, not 1698 logits per frame read back
    graphs.rec.append([
      { op: "Softmax", name: "peak_softmax", inputs: ["logits"], outputs: ["__sm"], attrs: { axis: -1 } },
      { op: "ReduceMax", name: "peak_max", inputs: ["__sm"], outputs: ["peak"], attrs: { axes: [-1], keepdims: 0 } },
    ]);
    o.nets = Object.fromEntries(MODELS.map((m) => [m, new Net(graphs[m], gpu)]));
    o.nVocab = parseInt(graphs.tsr_rel.meta?.n_vocab ?? "0", 10);
    o.nFeat = graphs.tsr_rel.inputs.find((i) => i.name === "feat")?.dims?.at(-1) ?? 41;
    o.vocab = new Vocab(JSON.parse(meta.vocab).chars);
    o.height = meta.rec_height;
    o.window = meta.rec_window ?? 1;
    o.longSide = meta.det_long_side;
    o.thumb = [12, 48, meta.order_thumbs_interp ?? "area"];
    o.colSpans = String(meta.tsr_rel_span ?? "geo");
    o.verifier = new TableVerifier(verify);
    o.loadMs = now() - t0;
    log(`models loaded (${(o.bytes / 1024).toFixed(0)} KB, ${backend}) in ${o.loadMs.toFixed(0)} ms`);
    return o;
  }

  // ---------------------------------------------------------------- one page

  async read(gray, { turn = true } = {}) {
    const t0 = now();
    const small = await preview(gray, PREVIEW_SIDE, this.ops);
    const a = await estimateSkew(small, 800, this.ops);
    let k = 0;
    if (turn) {
      const p = await this.orientationProbs(Math.abs(a) >= DESKEW_MIN ? await rotatePage(small, a, this.ops) : small);
      k = p.indexOf(Math.max(...p));
      if (!(p[k] > ORIENT_MIN)) {
        const sideways = p[1] + p[3] + (p.length > VERTICAL ? p[VERTICAL] : 0);
        k = sideways >= SIDEWAYS_MASS ? await this.readTurn(gray, a, small, p) : 0;
      } else if (k === 2) k = await this.readHalfTurn(gray, a, small);
    }
    const orientMs = now() - t0;
    const page = await this.readAt(gray, k, a, small);
    page.timings.orient_ms += orientMs;
    return page;
  }

  async orientationProbs(gray) {
    const r = await this.nets.orient.run({ x: F([1, 1, ORIENT_SIDE, ORIENT_SIDE], await orientInput(gray, ORIENT_SIDE, this.ops)) }, ["p"]);
    return Array.from(r.p.data);
  }

  async readTurn(gray, a, small, p) {
    const conf = async (g, bx) => (bx.length ? mean((await this.recognize(g, bx)).map((r) => r[1])) : 0.0);
    const [up] = await this.turnPage(gray, 0, a, small);
    const [ccw] = await this.turnPage(gray, 3, a, small);
    const sel = longestFirst(await this.detect(ccw));
    const cw = rot90(ccw, 2), w = ccw.w, h = ccw.h;
    const selCw = sel.map((b) => [w - b[2], h - b[3], w - b[0], h - b[1], b[4]]);
    const side = p.length > VERTICAL && p[VERTICAL] > p[3] ? VERTICAL : 3;
    const scores = [[0, await conf(up, longestFirst(await this.detect(up)))], [1, await conf(cw, selCw)], [side, await conf(ccw, sel)]];
    let best = scores[0];
    for (const s of scores) if (s[1] > best[1]) best = s;
    return best[1] > 0 ? best[0] : 0;
  }

  async readHalfTurn(gray, a, small) {
    const conf = async (g) => { const bx = longestFirst(await this.detect(g)); return bx.length ? mean((await this.recognize(g, bx)).map((r) => r[1])) : 0.0; };
    const [up] = await this.turnPage(gray, 0, a, small);
    const [down] = await this.turnPage(gray, 2, a, small);
    return (await conf(down)) > (await conf(up)) ? 2 : 0;
  }

  async turnPage(gray, k, a, small) {
    const q = k === VERTICAL ? 1 : -k;
    if (k === VERTICAL) gray = rot90(gray, 1);
    else if (k) gray = rot90(gray, -k);
    if (k === 1 || k === 3 || k === VERTICAL) a = await estimateSkew(small ? rot90(small, q) : gray, 800, this.ops);
    if (Math.abs(a) >= DESKEW_MIN) gray = await rotatePage(gray, a, this.ops);
    else a = 0.0;
    return [gray, k, a];
  }

  async readAt(gray, k, a, small) {
    const t = {};
    let t0 = now();
    const [g2, k2, skew] = await this.turnPage(gray, k, a, small);
    t.orient_ms = now() - t0;
    t0 = now();
    const boxes = await this.detect(g2);
    t.det_ms = now() - t0;
    t0 = now();
    const vertical = k2 === VERTICAL;
    const rec = await this.recognize(g2, boxes);
    t.rec_ms = now() - t0;
    const page = await this.assemble(g2, boxes, rec, t, vertical);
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

  // ---------------------------------------------------------------- detection

  async detectAt(gray, longSide) {
    const { x, ph, pw, scale } = pageToInput(gray, longSide);
    const r = await this.nets.det.run({ x: F([1, 1, ph, pw], x) }, ["out"]);
    const [, , h, w] = r.out.dims;
    this.prob = { logit: r.out.data.subarray(0, h * w), h, w, s: scale };
    return [decodeDet(r.out.data, h, w), scale];
  }

  async detect(gray) {
    // this.prob is the last detector map (one float per output cell, several MB on a scan page); detectTiled
    // reads it, and nothing after detect() does, so it is dropped here rather than held until the next page
    try { return await this.detectOnce(gray); } finally { this.prob = null; }
  }

  async detectOnce(gray) {
    let [boxes, s] = await this.detectAt(gray, this.longSide);
    if (boxes.length >= 8) {
      const medH = median(boxes.map((b) => b[3] - b[1]));
      if (medH < ADAPTIVE_MIN_H) {
        const ls = Math.floor(Math.trunc(Math.min(ADAPTIVE_MAX_SIDE, (this.longSide * ADAPTIVE_TARGET_H) / Math.max(medH, 1.0))) / 32) * 32;
        if (ls > this.longSide) [boxes, s] = await this.detectAt(gray, ls);
      }
    }
    if (Math.max(gray.w, gray.h) > TILE_MIN_SIDE && boxes.length >= 8 && median(boxes.map((b) => b[3] - b[1])) < ADAPTIVE_MIN_H) return this.detectTiled(gray);
    return boxes.map((b) => {
      const c = b.slice();
      for (let j = 0; j < 4; j++) c[j] = f32(c[j] / s);
      c[0] = Math.min(Math.max(c[0], 0), gray.w); c[2] = Math.min(Math.max(c[2], 0), gray.w);
      c[1] = Math.min(Math.max(c[1], 0), gray.h); c[3] = Math.min(Math.max(c[3], 0), gray.h);
      return c;
    });
  }

  // pipeline._detect_tiled: overlapping TILE x TILE detector inputs at TILE_SCALE over the text regions
  async detectTiled(gray) {
    const { logit, h: lh, w: lw, s } = this.prob;
    const lim = Math.log(TILE_REGION_P / (1 - TILE_REGION_P));
    const region = dilate5(Uint8Array.from(logit, (v) => (v > lim ? 1 : 0)), lw, lh);
    const h = gray.h, w = gray.w, k = TILE_SCALE, step = TILE - TILE_OVERLAP, span = TILE / k;
    const sh = Math.ceil(h * k), sw = Math.ceil(w * k);
    const ys = [], xs = [];
    for (let v = 0; v < Math.max(1, sh - TILE_OVERLAP); v += step) ys.push(v);
    for (let v = 0; v < Math.max(1, sw - TILE_OVERLAP); v += step) xs.push(v);
    const found = [];
    for (const ty of ys)
      for (const tx of xs) {
        const py0 = ty / k, px0 = tx / k, py1 = Math.min(h, py0 + span), px1 = Math.min(w, px0 + span);
        const ra = Math.trunc((py0 * s) / OUT_STRIDE), rb = Math.min(lh, Math.ceil((py1 * s) / OUT_STRIDE) + 1);
        const ca = Math.trunc((px0 * s) / OUT_STRIDE), cb = Math.min(lw, Math.ceil((px1 * s) / OUT_STRIDE) + 1);
        let any = false;
        for (let y = ra; y < rb && !any; y++) for (let x = ca; x < cb; x++) if (region[y * lw + x]) { any = true; break; }
        if (!any) continue;
        const cy0 = Math.trunc(py0), cy1 = Math.ceil(py1), cx0 = Math.trunc(px0), cx1 = Math.ceil(px1);
        const crop = img(cx1 - cx0, cy1 - cy0);
        for (let y = cy0; y < cy1; y++) crop.data.set(gray.data.subarray(y * w + cx0, y * w + cx1), (y - cy0) * crop.w);
        const inp = pageToInput(crop, pyRound(Math.max(crop.w, crop.h) * k));
        const r = await this.nets.det.run({ x: F([1, 1, inp.ph, inp.pw], inp.x) }, ["out"]);
        const b = decodeDet(r.out.data, r.out.dims[2], r.out.dims[3]);
        const m = TILE_OVERLAP / 2 / k;
        const kx0 = px0 + (tx > 0 ? m : -1e9), ky0 = py0 + (ty > 0 ? m : -1e9);
        const kx1 = px1 - (tx + step < sw - TILE_OVERLAP ? m : -1e9), ky1 = py1 - (ty + step < sh - TILE_OVERLAP ? m : -1e9);
        for (const row0 of b) {
          const row = [row0[0] / inp.scale + px0, row0[1] / inp.scale + py0, row0[2] / inp.scale + px0, row0[3] / inp.scale + py0, row0[4]].map(f32);
          const cx = (row[0] + row[2]) / 2, cy = (row[1] + row[3]) / 2;
          if (!(cx >= kx0 && cx < kx1 && cy >= ky0 && cy < ky1)) continue;
          const lhh = row[3] - row[1];
          const edge = row[0] < kx0 + lhh || row[2] > kx1 - lhh || row[1] < ky0 + lhh || row[3] > ky1 - lhh;
          found.push([`${ty},${tx}`, row, edge]);
        }
      }
    if (!found.length) return [];
    const boxes = found.map((f) => f[1]), alive = found.map(() => true);
    const edge = found.map((f, i) => (f[2] ? i : -1)).filter((i) => i >= 0);
    for (const a of edge) {
      if (!alive[a]) continue;
      for (const c of edge) {
        if (c === a || !alive[c] || found[c][0] === found[a][0]) continue;
        const A = boxes[a], C = boxes[c];
        const hgt = Math.min(A[3] - A[1], C[3] - C[1]), vov = Math.min(A[3], C[3]) - Math.max(A[1], C[1]);
        const gap = Math.max(A[0], C[0]) - Math.min(A[2], C[2]);
        if (hgt > 0 && vov > 0.5 * hgt && gap < hgt) {
          boxes[a] = [Math.min(A[0], C[0]), Math.min(A[1], C[1]), Math.max(A[2], C[2]), Math.max(A[3], C[3]), Math.max(A[4], C[4])];
          alive[c] = false;
        }
      }
    }
    return boxes.filter((_, i) => alive[i]).map((b) => [Math.min(Math.max(b[0], 0), w), Math.min(Math.max(b[1], 0), h), Math.min(Math.max(b[2], 0), w), Math.min(Math.max(b[3], 0), h), b[4]].map(f32));
  }

  // ---------------------------------------------------------------- recognition

  // (text, confidence, tokens [[id, page x]]) per line box
  async recognize(gray, boxes) {
    if (!boxes.length) return [];
    const dark = boxes.map((b) => (this.window > 1 ? isDarkLine(gray, b) : false));
    // the band crop's width sets the batches and maps CTC frames back to the page
    const widths = boxes.map((b) => cropGeom(b, this.height, 1).outW);
    const out = boxes.map(() => ["", 0.0, []]);
    for (const idx of widthBatches(widths)) {
      const b = padBatch(idx.map((j) => cropLine(gray, boxes[j], this.height, this.window, dark[j])));
      const r = await this.nets.rec.run({ x: F([b.B, 1, b.H, b.W], b.data), widths: { dtype: "i64", dims: [b.B], data: Float64Array.from(b.widths) } }, ["ids", "lengths", "peak"]);
      const T = r.ids.dims[1], stride = b.W / Math.max(T, 1);
      idx.forEach((j, k) => {
        const n = Number(r.lengths.data[k]);
        const t = [], ids = [];
        let cs = 0;
        for (let i = 0; i < n; i++) {
          const id = Number(r.ids.data[k * T + i]);
          if (id !== 0 && (i === 0 || id !== Number(r.ids.data[k * T + i - 1]))) { t.push(i); ids.push(id); cs += r.peak.data[k * T + i]; }
        }
        const conf = t.length ? f32(cs / t.length) : 0.0;
        const [x0, y0, x1, y1] = boxes[j];
        const h = Math.max(1.0, y1 - y0);
        const ix0 = Math.floor(x0 - PAD_X * h);
        const f = (Math.ceil(x1 + PAD_X * h) - ix0) / widths[j];
        const toks = ids.map((id, q) => [id, ix0 + (t[q] + 0.5) * stride * f]);
        out[j] = conf >= MIN_CONF ? [this.vocab.decode(ids), conf, toks] : ["", conf, []];
      });
    }
    return out;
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

  // gb: boxes as the order model reads them (mirrored on a right-to-left page); boxes: on the page image
  async readingOrder(gb, texts, wh, gray, boxes) {
    const n = gb.length;
    if (n < 2) return [n ? orderXycut(gb) : [], null];
    const [th, tw, interp] = this.thumb;
    const r = await this.nets.order.run({
      feats: F([1, n, 16], lineFeatures(gb, wh[0], wh[1], texts)),
      mask: { dtype: "bool", dims: [1, n], data: new Uint8Array(n).fill(1) },
      thumbs: F([1, n, 1, th, tw], lineThumbs(gray, boxes, th, tw, interp)),
      has_img: F([1, n], new Float32Array(n).fill(1)),
    }, ["a", "cls", "same"]);
    const cls = Float32Array.from(r.cls.data), same = Float32Array.from(r.same.data);
    return [decodeBlocksOrder(r.a.data, same, gb, cls, n), { cls, same }];
  }

  // pipeline.table_blocks: HTML per table block (key: its line indices joined by ","), from tsr_rel
  async tableBlocks(gray, boxes, rec, order, layout) {
    const out = new Map(), n = boxes.length;
    const nets = {
      nFeat: this.nFeat, nVocab: this.nVocab,
      split: async (x, h, w) => (await this.nets.tsr_split.run({ x: F([1, 1, h, w], x) }, ["logits"])).logits,
      rel: (inp) => this.nets.tsr_rel.run(inp, ["pair", "tag"]),
    };
    for (const blk of splitBlocks(order, layout.same, n)) {
      if (blk.length < 2 || clsArgmax(layout.cls, blk) !== TABLE) continue;
      const html = await readTable(nets, gray, blk.map((i) => [boxes[i], rec[i][2]]), (t) => this.isSpace(t), (t) => this.decodeToks(t), !!this.pageRtl, this.colSpans);
      if (html) out.set(blk.join(","), html);
    }
    return out;
  }

  async assemble(gray, boxes, rec, t, vertical = false) {
    const wh = [gray.w, gray.h];
    let t0 = now();
    const letters = rec.flatMap((r) => Array.from(r[0]).filter(isAlpha));
    const nRtl = letters.filter(isRtl).length;
    this.pageRtl = nRtl > letters.length - nRtl;
    const width = wh[0];
    const geo = (b) => (this.pageRtl ? [width - b[2], b[1], width - b[0], b[3]] : b);
    let nb = [], nrec = [];
    const cuts = boxes.length ? this.gutterCuts(boxes, rec) : [];
    boxes.forEach((b, i) => {
      for (const [bx, tx, tk] of this.splitLine(b, rec[i][2], SPLIT_GAP, cuts[i])) { nb.push(bx.map(f32)); nrec.push([tx, rec[i][1], tk]); }
    });
    [boxes, rec] = tidyLines(nb, nrec, this.pageRtl, this.vocab.index.get(" "));
    const texts = rec.map((r) => r[0]);
    const gb = boxes.map(geo);
    let [order, layout] = await this.readingOrder(gb, texts, wh, gray, boxes);
    const n = boxes.length;
    if (vertical && layout) {
      const blocks = xycutBlocks(boxes);
      order = blocks.flat();
      const same = new Float32Array(n * n).fill(-1);
      for (const b of blocks) for (const i of b) for (const j of b) same[i * n + j] = 1;
      const cls = Float32Array.from(layout.cls);
      for (const c of GRID_LABELS) { const k = BLOCK_CLASSES.indexOf(c); for (let i = 0; i < n; i++) cls[i * 10 + k] = -1e4; }
      layout = { cls, same };
    }
    t.order_ms = now() - t0;
    const lines = order.map((i) => ({ box: boxes[i].slice(0, 4).map((v) => pyRound(v * 10) / 10), text: rec[i][0], conf: pyRound(rec[i][1] * 1e4) / 1e4 }));
    let md = null, blocks = [];
    if (layout) {
      t0 = now();
      const bboxes = () => pageBlocks(gb, texts, order, layout.cls, layout.same, n).map((b) => ({ ...b, bbox: geo(b.bbox).map((v) => pyRound(v * 10) / 10) }));
      blocks = bboxes();
      const cells = new Map(boxes.map((b, i) => [i, this.splitLine(b, rec[i][2], CELL_GAP).map(([bx, tx]) => [geo(bx), tx])]));
      let tables = vertical ? null : await this.tableBlocks(gray, boxes, rec, order, layout);
      if (!vertical) {
        const [cls, tab] = this.verifier.apply(gb, texts, order, layout.cls, layout.same, n, cells, tables, gray);
        if (cls !== layout.cls) { layout = { cls, same: layout.same }; tables = tab; blocks = bboxes(); }
      }
      md = pageMarkdown(gb, texts, order, layout.cls, layout.same, n, { keepFurniture: this.furniture, cells, tables });
      t.table_ms = now() - t0;
    } else if (boxes.length < 2) md = texts.join("\n");
    t.total_ms = Object.values(t).reduce((s, v) => s + v, 0);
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
