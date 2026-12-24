// Every crop that feeds a net (PLAN.md 4.2). Corner arithmetic follows NumPy's scalar types in the
// reference: f32 marks each place where the Python value is a float32.
import { img, resize, pyRound, perspective, warpPerspective } from "./imgproc.js";

const f32 = Math.fround;
const INK = Float32Array.from({ length: 256 }, (_, v) => 1 - f32(v / 255));
const P18 = f32(0.18), P09 = f32(P18 * 0.5);

// a rectangle of the image; the caller keeps it inside
function sub(g, x0, y0, x1, y1) {
  const out = img(x1 - x0, y1 - y0);
  for (let y = y0; y < y1; y++) out.data.set(g.data.subarray(y * g.w + x0, y * g.w + x1), (y - y0) * out.w);
  return out;
}

// det.letterbox: the page scaled into the top left of an H x W canvas, as ink
export function letterbox(gray, H, W) {
  const s = Math.min(H / gray.h, W / gray.w);
  const nh = Math.max(1, Math.trunc(gray.h * s)), nw = Math.max(1, Math.trunc(gray.w * s));
  const r = resize(gray, nw, nh, "area").data, x = new Float32Array(H * W);
  for (let y = 0; y < nh; y++) for (let i = 0; i < nw; i++) x[y * W + i] = INK[r[y * nw + i]];
  return { x, s };
}

const warpTo = (gray, q, W, H) =>
  warpPerspective(gray, perspective(q, [[0, 0], [W, 0], [W, H], [0, H]]), W, H, "replicate");

// the box branch of rec.crop_rec_line, and det._crop_box_32: 9% of the height added on every side.
// f64: the box holds np.float64 values, so the offset is not rounded to float32 before it is added
function cropBox(gray, box, H, maxW, f64) {
  const [x0, y0, x1, y1] = box, h = y1 - y0, w = x1 - x0;
  if (h < 3 || w < 3) return null;
  const k = f64 ? P09 * h : f32(P09 * f32(h));
  const W = pyRound((w + 0.18 * h) * H / (h * (1.0 + 0.18)));
  if (W < 4 || W > maxW) return null;
  const l = f32(f32(x0) - k), t = f32(f32(y0) - k), r = f32(f32(x1) + k), b = f32(f32(y1) + k);
  return warpTo(gray, [[l, t], [r, t], [r, b], [l, b]], W, H);
}

// np.linalg.norm(a - b) of two float32 points
function dist(a, b) {
  const dx = f32(a[0] - b[0]), dy = f32(a[1] - b[1]);
  return f32(Math.sqrt(f32(f32(dx * dx) + f32(dy * dy))));
}
const quadF32 = (q) => q.map((p) => [f32(p[0]), f32(p[1])]);

// rec.crop_rec_line; the quad branch is float32 throughout and pads 18% above and below
export function cropLine(gray, rec, { H = 64, maxW = 8192, f64 = false } = {}) {
  if (!rec.quad) return cropBox(gray, rec.box, H, maxW, f64);
  const q = quadF32(rec.quad);
  const h = f32(f32(dist(q[3], q[0]) + dist(q[2], q[1])) / 2), w = f32(f32(dist(q[1], q[0]) + dist(q[2], q[3])) / 2);
  if (h < 3 || w < 3) return null;
  const up = [0, 1].map((k) => f32(f32(q[0][k] - q[3][k]) / h));
  const half = [0, 1].map((k) => f32(f32(f32(q[1][k] - q[0][k]) / w) * 0.5));
  const c = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, s], i) =>
    [0, 1].map((k) => f32(q[i][k] + f32(f32(f32(u * up[k] + s * half[k]) * P18) * h))));
  const h2 = f32(h * f32(1.0 + 2.0 * 0.18)), w2 = f32(w + f32(P18 * h));
  const W = pyRound(f32(f32(w2 * H) / h2));
  if (W < 4 || W > maxW) return null;
  return warpTo(gray, c, W, H);
}

// det._crop_box_32
export const cropBox32 = (gray, box) => cropBox(gray, box, 32, 4096, false);

// route.crop_route_line: 20% padding above and below, 30% of the height left and right, white outside the page
export function routeCrop(gray, box) {
  const [x0, y0, x1, y1] = box, H = 32, h = Math.max(1, y1 - y0), py = (1 * (1.0 + 2.0 * 0.2) - 1.0) / 2.0, px = 0.3;
  const ix0 = Math.floor(x0 - px * h), iy0 = Math.floor(y0 - py * h), ix1 = Math.ceil(x1 + px * h), iy1 = Math.ceil(y1 + py * h);
  const cw = Math.max(1, ix1 - ix0), ch = Math.max(1, iy1 - iy0), c = img(cw, ch);
  c.data.fill(255);
  const sx0 = Math.max(0, ix0), sy0 = Math.max(0, iy0), sx1 = Math.min(gray.w, ix1), sy1 = Math.min(gray.h, iy1);
  if (sx1 > sx0) for (let y = sy0; y < sy1; y++)
    c.data.set(gray.data.subarray(y * gray.w + sx0, y * gray.w + sx1), (y - iy0) * cw + sx0 - ix0);
  const w = Math.max(8, Math.min(512, pyRound(cw * H / ch)));
  return { w, x: Float32Array.from(resize(c, w, H, ch > H ? "area" : "linear").data, (v) => INK[v]) };
}

// math1d.line_crop and prep_h: the line with 4 px around it, scaled to 96 rows
export function mathCrop(gray, quad) {
  const p = quadF32(quad), H = 96;
  const w = Math.max(8, pyRound(Math.max(dist(p[1], p[0]), dist(p[2], p[3]))));
  const h = Math.max(8, pyRound(Math.max(dist(p[3], p[0]), dist(p[2], p[1]))));
  const mean = [0, 1].map((k) => f32(f32(f32(f32(p[0][k] + p[1][k]) + p[2][k]) + p[3][k]) / 4));
  const q = p.map((v) => v.map((c, k) => f32(c + Math.sign(f32(c - mean[k])) * 4)));
  const M = perspective(q, [[0, 0], [w + 7, 0], [w + 7, h + 7], [0, h + 7]]);
  const g = warpPerspective(gray, M, w + 8, h + 8, 255);
  return resize(g, Math.max(16, Math.min(2048, pyRound(g.w * H / g.h))), H, g.h > H ? "area" : "cubic");
}

// route.tighten_strip_box: trims outer bands of pure white (>= 252) from a single-line image
export function tightenStrip(gray, box) {
  const [x0, y0, x1, y1] = box, { w: W, h: H, data } = gray;
  const ix0 = Math.max(0, Math.floor(x0)), iy0 = Math.max(0, Math.floor(y0));
  const ix1 = Math.min(W, Math.ceil(x1)), iy1 = Math.min(H, Math.ceil(y1)), sw = ix1 - ix0, sh = iy1 - iy0;
  if (sw <= 0 || sh <= 0 || sw * sh < 64) return box;
  let l = ix1, r = -1, t = -1, b = -1;
  for (let y = iy0; y < iy1; y++)
    for (let x = ix0; x < ix1; x++) {
      if (data[y * W + x] >= 252) continue;
      if (t < 0) t = y;
      b = y;
      if (x < l) l = x;
      if (x > r) r = x;
    }
  if (t < 0) return box;
  const th = b + 1 - t, tw = r + 1 - l;
  if (th < 8 || tw < 8 || (th >= 0.85 * sh && tw >= 0.85 * sw)) return box;
  const pad = Math.max(2.0, 0.08 * th);
  return [Math.max(0, l - pad), Math.max(0, t - pad), Math.min(W, r + 1 + pad), Math.min(H, b + 1 + pad)];
}

// rec._strip_crop
export function stripCrop(gray, box) {
  const b = tightenStrip(gray, box).map(pyRound);
  const x0 = Math.max(0, b[0]), y0 = Math.max(0, b[1]), x1 = Math.min(gray.w, b[2]), y1 = Math.min(gray.h, b[3]);
  return x1 > x0 && y1 > y0 && (x1 - x0) * (y1 - y0) >= 64 ? sub(gray, x0, y0, x1, y1) : gray;
}

// rec._hw_prep: 9% of the height replicated on every side, then 64 rows
export function hwPrep(im) {
  const p = pyRound(0.09 * im.h), g = img(im.w + 2 * p, im.h + 2 * p);
  for (let y = 0; y < g.h; y++) {
    const r = Math.min(Math.max(y - p, 0), im.h - 1) * im.w, o = y * g.w;
    g.data.fill(im.data[r], o, o + p);
    g.data.set(im.data.subarray(r, r + im.w), o + p);
    g.data.fill(im.data[r + im.w - 1], o + p + im.w, o + g.w);
  }
  return resize(g, Math.min(4096, Math.max(8, pyRound(g.w * 64 / g.h))), 64, "area");
}

// rows of one batch, padded on the right with 0 to a multiple of mult
function pack(crops, H, mult, minW, put) {
  const widths = Int32Array.from(crops, (c) => c.w), B = crops.length;
  const W = Math.max(minW, Math.ceil(widths.reduce((a, b) => Math.max(a, b), 0) / mult) * mult);
  const x = new Float32Array(B * H * W);
  crops.forEach((c, b) => { for (let y = 0; y < H; y++) put(x, (b * H + y) * W, c, y * c.w); });
  return { x, B, W, widths };
}
export const packImgs = (crops, mult, minW = 0) => pack(crops, crops[0].h, mult, minW,
  (x, o, c, r) => { for (let i = 0; i < c.w; i++) x[o + i] = INK[c.data[r + i]]; });
export const packInk = (crops) => pack(crops, 32, 8, 32, (x, o, c, r) => x.set(c.x.subarray(r, r + c.w), o));
