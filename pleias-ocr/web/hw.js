// Lines of a handwritten page (rec.py LazyLineNet and _vendor/hw_crop.py crop_line): LineNet marks the baselines,
// and each line is cut out along its own curve. Loaded only for such pages. PLAN.md 4.7.
import { img, pyRound, resize, components, histogram, percentileHist, median, fillPolygon } from "./imgproc.js";
import { hwPrep } from "./crops.js";
import { aboveThr, mean } from "./det.js";

const LONG = 1600, STRIDE = 2, CORE = 0.22, SHRINK = 0.15;

const linspace = (a, b, n) => Array.from({ length: n }, (_, i) => (i === n - 1 ? b : i * ((b - a) / (n - 1)) + a));
// np.interp(x, xs, ys) for rising xs
function interp(x, xs, ys) {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let j = 0;
  while (xs[j + 1] <= x) j++;
  return xs[j] === x ? ys[j] : (ys[j + 1] - ys[j]) / (xs[j + 1] - xs[j]) * (x - xs[j]) + ys[j];
}

// the baselines: points xs, ys, the ends x0, x1, the line pitch p and the mean height ym, in pixels of the page
export function decodeLines(logits, h, w, k) {
  const { n, lab, stats } = components(aboveThr(logits, 0.5), w, h), f = STRIDE / k, out = [];
  for (let i = 1; i <= n; i++) {
    const [x, y, cw, ch, area] = stats.subarray(5 * i, 5 * i + 5);
    if (cw < 6 || area < 12) continue;
    const cols = new Int32Array(cw), sy = new Float64Array(cw);
    for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) if (lab[(y + r) * w + x + c] === i) { cols[c]++; sy[c] += r; }
    const pitch = Math.max(2, median(cols.filter((c) => c > 0)) / (2 * CORE)), step = Math.max(1, Math.trunc(pitch / 2));
    let bx = [], by = [];
    for (let a = 0; a < cw; a += step) {
      let c = 0, s = 0;
      for (let j = a; j < Math.min(cw, a + step); j++) { c += cols[j]; s += sy[j]; }
      if (c) { bx.push(x + a + step / 2); by.push(y + s / c); }
    }
    if (bx.length === 1) { bx = [x, x + cw]; by = [by[0], by[0]]; }
    out.push({ xs: bx.map((v) => v * f), ys: by.map((v) => v * f), x0: (x - SHRINK * pitch) * f, x1: (x + cw + SHRINK * pitch) * f, p: pitch * f, ym: mean(by) * f });
  }
  return out;
}

// top to bottom, the left column before the right one where a gap divides the lines
function order(lines, depth = 0) {
  const down = () => [...lines].sort((a, b) => a.ym - b.ym);
  if (lines.length < 6 || depth > 2) return down();
  const a = Math.min(...lines.map((l) => l.x0)), b = Math.max(...lines.map((l) => l.x1)), left = (l, g) => (l.x0 + l.x1) / 2 < g;
  let best = null;
  for (const g of linspace(a + 0.2 * (b - a), a + 0.8 * (b - a), 121)) {
    const cross = lines.filter((l) => l.x0 + 0.02 * (b - a) < g && g < l.x1 - 0.02 * (b - a)).length, off = Math.abs(g - (a + b) / 2);
    const nl = lines.filter((l) => left(l, g)).length;
    if (nl >= 3 && lines.length - nl >= 3 && (!best || cross < best.cross || (cross === best.cross && off < best.off))) best = { cross, off, g };
  }
  if (!best || best.cross > Math.max(1, 0.05 * lines.length)) return down();
  return [...order(lines.filter((l) => left(l, best.g)), depth + 1), ...order(lines.filter((l) => !left(l, best.g)), depth + 1)];
}

// hw_crop.crop_line: the band around the baseline, everything outside it painted in the paper's gray
function cropAlong(gray, { xs, ys, x0, x1, p }) {
  const l = Math.max(0, Math.trunc(x0) - 0.5 * p), r = Math.min(gray.w, Math.ceil(x1) + 0.5 * p);
  const xx = linspace(l, r, 24), yy = xx.map((x) => interp(x, xs, ys));
  const poly = [...xx.map((x, i) => [x, yy[i] - 0.6 * p]), ...xx.map((x, i) => [x, yy[i] + 0.55 * p]).reverse()], py = poly.map((q) => q[1]);
  const Y0 = Math.max(0, Math.trunc(Math.min(...py))), Y1 = Math.min(gray.h, Math.trunc(Math.max(...py)) + 1);
  const X0 = Math.max(0, Math.trunc(l)), X1 = Math.min(gray.w, Math.trunc(r)), w = X1 - X0, h = Y1 - Y0;
  if (w < 4 || h < 4) return null;
  const c = img(w, h), mask = fillPolygon(poly.map(([x, y]) => [x - X0, y - Y0]), w, h);
  for (let y = 0; y < h; y++) c.data.set(gray.data.subarray((Y0 + y) * gray.w + X0, (Y0 + y) * gray.w + X1), y * w);
  const outside = c.data.filter((_, i) => !mask[i]), of = outside.length > 50 ? outside : c.data;
  const paper = Math.trunc(percentileHist(histogram(of), of.length, of === outside ? 50 : 80));
  for (let i = 0; i < mask.length; i++) if (!mask[i]) c.data[i] = paper;
  return c;
}

// null when fewer than two lines were found; polys: box index -> crop for the handwriting net, 64 px high.
// trace(name, value): sees the baselines, for run/check_read.mjs
export async function segmentPage(nets, gray, trace = null) {
  const k = LONG / Math.max(gray.h, gray.w), g = resize(gray, pyRound(gray.w * k), pyRound(gray.h * k), k < 1 ? "area" : "linear", k);
  const hist = histogram(g.data), bg = percentileHist(hist, g.data.length, 80), ink = percentileHist(hist, g.data.length, 0.5);
  const lut = Float32Array.from({ length: 256 }, (_, v) => Math.min(1, Math.max(0, (bg - v) / Math.max(30, bg - ink))));
  const H = Math.ceil(g.h / 32) * 32, W = Math.ceil(g.w / 32) * 32, x = new Float32Array(H * W);
  for (let y = 0; y < g.h; y++) for (let i = 0; i < g.w; i++) x[y * W + i] = lut[g.data[y * g.w + i]];
  const lines = decodeLines(await nets.linenet(x, H, W), H / STRIDE, W / STRIDE, k);
  trace?.("linenet.lines", lines);
  const ordered = order(lines), boxes = [], polys = new Map();
  if (ordered.length < 2) return null;
  for (const d of ordered) {
    const yy = linspace(d.x0, d.x1, 24).map((v) => interp(v, d.xs, d.ys));
    const b = [Math.max(0, d.x0), Math.max(0, Math.min(...yy) - 0.6 * d.p), Math.min(gray.w, d.x1), Math.min(gray.h, Math.max(...yy) + 0.55 * d.p)];
    if (b[2] - b[0] < 4 || b[3] - b[1] < 4) continue;
    const c = cropAlong(gray, d);
    if (c && c.w >= 8) polys.set(boxes.length, hwPrep(c));
    boxes.push(b);
  }
  return { boxes, polys };
}
