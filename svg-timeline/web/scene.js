// Self-painting SVG: any image traced into flat-color regions, then given a
// timeline (sketch → paint → hold → fall → erase) compiled to CSS
// keyframes. Browser port of ../build.py and ../timeline.py; the tracer
// internals (blur, kmeans*, majority, absorbSmall, components, traceLoops,
// isJunction, simplifyLoop, curvedPathData) come from svg-in-browser/web/trace.js.

// ---------- timeline compiler (timeline.py) ----------

const EASE = {
  linear: "linear", in: "cubic-bezier(.55,0,1,.45)", out: "cubic-bezier(.23,1,.32,1)",
  inOut: "cubic-bezier(.77,0,.175,1)", sine: "cubic-bezier(.37,0,.63,1)",
};

const n3 = (v) => {
  if (typeof v === "string") return v;
  let t = (Math.round(v * 1000) / 1000).toString();
  if (t.startsWith("0.")) t = t.slice(1);
  else if (t.startsWith("-0.")) t = "-" + t.slice(2);
  return t === "-0" ? "0" : t;
};

/** States on an absolute clock; each segment's easing sits on its first state. */
class Motion {
  constructor(start) { this.points = [[0, { ...start }, null]]; }
  get now() { return this.points[this.points.length - 1][0]; }
  at(t) {
    if (t < this.now - 1e-9) throw new Error(`at(${t}) goes back before ${this.now}`);
    if (t > this.now + 1e-9) this.points.push([t, { ...this.points[this.points.length - 1][1] }, null]);
    return this;
  }
  to(dur, ease, values) {
    const last = this.points[this.points.length - 1];
    last[2] = ease;
    this.points.push([this.now + dur, { ...last[1], ...values }, null]);
    return this;
  }
  keyframes(duration) {
    const pts = this.points.map((p) => [...p]);
    if (pts[pts.length - 1][0] < duration - 1e-9) pts.push([duration, { ...pts[pts.length - 1][1] }, null]);
    const groups = new Map();
    for (const [t, vals, ease] of pts) {
      let decl = Object.entries(vals).map(([k, v]) => `${k}:${n3(v)}`).join(";");
      if (ease && ease !== "linear") decl += `;animation-timing-function:${EASE[ease] || ease}`;
      if (!groups.has(decl)) groups.set(decl, []);
      groups.get(decl).push(n3((100 * Math.min(t, duration)) / duration) + "%");
    }
    return [...groups].map(([d, p]) => `${p.join(",")}{${d}}`).join("");
  }
}

/** Interns keyframe bodies and animation rules by their text. */
class Sheet {
  constructor(duration, prefix) { this.duration = duration; this.prefix = prefix; this.frames = new Map(); this.rules = new Map(); }
  cls(motion, duration = this.duration, delay = 0) {
    const body = motion.keyframes(duration);
    if (!this.frames.has(body)) this.frames.set(body, `k${this.prefix}${this.frames.size}`);
    let rule = `animation-name:${this.frames.get(body)}`;
    if (duration !== this.duration) rule += `;animation-duration:${n3(duration)}s`;
    if (delay) rule += `;animation-delay:${n3(delay)}s`;
    if (!this.rules.has(rule)) this.rules.set(rule, `${this.prefix}${this.rules.size}`);
    return this.rules.get(rule);
  }
  css() {
    return [...[...this.frames].map(([b, k]) => `@keyframes ${k}{${b}}`), ...[...this.rules].map(([r, c]) => `.${c}{${r}}`)].join("\n");
  }
}

// ---------- tracing into regions ----------

/** Convex hull of [x, y] points (monotone chain), counter-clockwise, no repeated end point. */
function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  if (p.length < 3) return p;
  const lo = [], hi = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return lo.slice(0, -1).concat(hi.slice(0, -1));
}

/**
 * Labels → regions: each 4-connected component's loops, color, area and centroid, and, given a
 * depth map (one value per pixel, larger = nearer, any scale), its median nearness in 0..1.
 */
async function traceRegions(image, { K, minArea, device, eps, seed, depth = null, focus = null }) {
  const { width: w, height: h, data } = image;
  let s = seed >>> 0;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const px = blur(data, w, h);
  const centers = seedCenters(px, K, rand);
  let labels = device ? await kmeansGPU(device, px, centers, K, 20) : kmeansCPU(px, centers, K, 20);
  labels = absorbSmall(majority(labels, w, h, K), w, h, minArea);
  const { comp, count } = components(labels, w, h);
  const ids = new Uint32Array(comp);
  const loops = traceLoops(ids, w, h, count);
  const W = w + 1, cache = new Map();
  const junction = (v) => isJunction(ids, w, h, v % W, (v - (v % W)) / W);
  const area = new Float64Array(count), sx = new Float64Array(count), sy = new Float64Array(count), lab = new Int32Array(count);
  const fov = new Float64Array(count);  // summed focus weight, for the periphery-to-focus order
  const sxx = new Float64Array(count), syy = new Float64Array(count), sxy = new Float64Array(count);
  const adj = new Map();  // c * count + d (c < d) -> shared border length, for grouping into shapes
  const edge = (c, d) => { if (c === d) return; const k = c < d ? c * count + d : d * count + c; adj.set(k, (adj.get(k) || 0) + 1); };
  for (let p = 0; p < w * h; p++) {
    const c = comp[p], x = p % w, y = (p - x) / w;
    area[c]++; sx[c] += x; sy[c] += y; lab[c] = labels[p];
    if (focus) fov[c] += focus[p];
    sxx[c] += x * x; syy[c] += y * y; sxy[c] += x * y;
    if (x + 1 < w) edge(c, comp[p + 1]);
    if (y + 1 < h) edge(c, comp[p + w]);
  }
  // Primitive fits: the ellipse and the rectangle with each region's mean and covariance, and how well
  // each covers it (intersection over union, counted on the pixel grid).
  const pr = new Float64Array(count * 8);  // mx, my, cos, sin, ellipse a, b, rect half-sides a, b
  for (let c = 0; c < count; c++) {
    const A = area[c], mx = sx[c] / A, my = sy[c] / A;
    const vxx = sxx[c] / A - mx * mx + 1 / 12, vyy = syy[c] / A - my * my + 1 / 12, vxy = sxy[c] / A - mx * my;
    const t = (vxx + vyy) / 2, d = Math.sqrt(((vxx - vyy) / 2) ** 2 + vxy * vxy);
    const l1 = Math.max(t + d, 1 / 12), l2 = Math.max(t - d, 1 / 12), th = 0.5 * Math.atan2(2 * vxy, vxx - vyy);
    pr.set([mx + 0.5, my + 0.5, Math.cos(th), Math.sin(th), 2 * Math.sqrt(l1), 2 * Math.sqrt(l2), Math.sqrt(3 * l1), Math.sqrt(3 * l2)], c * 8);
  }
  // Triangle fit: the largest triangle on the region's convex hull, grown about its centroid toward the
  // region's area (at most 1.3x), since an inscribed triangle is smaller than what it sits in.
  const tri = new Float64Array(count * 6), triA = new Float64Array(count);
  for (let c = 0; c < count; c++) {
    const pts = [];
    for (const l of loops[c]) for (const v of l) pts.push([v % W, (v - (v % W)) / W]);
    let hull = convexHull(pts);
    if (hull.length > 24) { const st = hull.length / 24; hull = Array.from({ length: 24 }, (_, i) => hull[Math.floor(i * st)]); }
    let best = 0, bi = 0, bj = 0, bk = 0;
    for (let i = 0; i < hull.length; i++) for (let j = i + 1; j < hull.length; j++) for (let k = j + 1; k < hull.length; k++) {
      const [a, b, q] = [hull[i], hull[j], hull[k]];
      const t = Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]));
      if (t > best) { best = t; bi = i; bj = j; bk = k; }
    }
    if (best === 0) { const o = c * 8; tri.fill(0, c * 6, c * 6 + 6); tri.set([pr[o], pr[o + 1], pr[o], pr[o + 1], pr[o], pr[o + 1]], c * 6); continue; }
    const V = [hull[bi], hull[bj], hull[bk]], gx = (V[0][0] + V[1][0] + V[2][0]) / 3, gy = (V[0][1] + V[1][1] + V[2][1]) / 3;
    const sc = Math.min(1.3, Math.max(1, Math.sqrt(area[c] / (best / 2))));
    tri.set(V.flatMap(([x, y]) => [gx + (x - gx) * sc, gy + (y - gy) * sc]), c * 6);
    triA[c] = (best / 2) * sc * sc;
  }
  const inE = new Float64Array(count), inR = new Float64Array(count), inT = new Float64Array(count);
  for (let p = 0; p < w * h; p++) {
    const c = comp[p], o = c * 8, x = p % w, y = (p - x) / w;
    const dx = x + 0.5 - pr[o], dy = y + 0.5 - pr[o + 1];
    const u = dx * pr[o + 2] + dy * pr[o + 3], v = -dx * pr[o + 3] + dy * pr[o + 2];
    if ((u / pr[o + 4]) ** 2 + (v / pr[o + 5]) ** 2 <= 1) inE[c]++;
    if (Math.abs(u) <= pr[o + 6] && Math.abs(v) <= pr[o + 7]) inR[c]++;
    if (triA[c]) {
      const t = c * 6, px0 = x + 0.5, py0 = y + 0.5;
      const e1 = (tri[t + 2] - tri[t]) * (py0 - tri[t + 1]) - (tri[t + 3] - tri[t + 1]) * (px0 - tri[t]);
      const e2 = (tri[t + 4] - tri[t + 2]) * (py0 - tri[t + 3]) - (tri[t + 5] - tri[t + 3]) * (px0 - tri[t + 2]);
      const e3 = (tri[t] - tri[t + 4]) * (py0 - tri[t + 5]) - (tri[t + 1] - tri[t + 5]) * (px0 - tri[t + 4]);
      if ((e1 >= 0 && e2 >= 0 && e3 >= 0) || (e1 <= 0 && e2 <= 0 && e3 <= 0)) inT[c]++;
    }
  }
  // Median nearness per region from a 32-bin histogram of the normalized depth.
  const BINS = 32, near = new Float64Array(count).fill(NaN);
  if (depth) {
    let lo = Infinity, hi = -Infinity;
    for (let p = 0; p < w * h; p++) { const v = depth[p]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const span = hi > lo ? hi - lo : 1, hist = new Uint32Array(count * BINS);
    for (let p = 0; p < w * h; p++) hist[comp[p] * BINS + Math.min(BINS - 1, Math.floor(((depth[p] - lo) / span) * BINS))]++;
    for (let c = 0; c < count; c++) {
      let seen = 0, b = 0;
      while (b < BINS - 1 && (seen += hist[c * BINS + b]) < area[c] / 2) b++;
      near[c] = (b + 0.5) / BINS;
    }
  }
  const regions = [];
  for (let c = 0; c < count; c++) {
    const simple = loops[c].map((l) => simplifyLoop(l, junction, W, eps, cache)).filter((l) => l.length >= 3);
    if (!simple.length) continue;
    const L = lab[c];
    const o = c * 8, eA = Math.PI * pr[o + 4] * pr[o + 5], rA = 4 * pr[o + 6] * pr[o + 7];
    regions.push({
      id: c, loops: simple, area: area[c], cx: sx[c] / area[c] / w, cy: sy[c] / area[c] / h, near: near[c], fov: fov[c] / area[c],
      color: shortHex(hex(centers.subarray(L * 4, L * 4 + 3))),
      prim: pr.subarray(o, o + 8), iouE: inE[c] / (area[c] + eA - inE[c]), iouR: inR[c] / (area[c] + rA - inR[c]),
      tri: tri.subarray(c * 6, c * 6 + 6), iouT: triA[c] ? inT[c] / (area[c] + triA[c] - inT[c]) : 0,
    });
  }
  return { regions, junction, W, adj, count, comp };
}

/** Underdrawing: borders of a heavily blurred 5-color posterization, smoothed, canvas edges cut. */
async function underdrawing(image, width, height, device) {
  const { width: w0, height: h0, data } = image;
  const f = Math.min(1, 340 / Math.max(w0, h0));
  const w = Math.max(8, Math.round(w0 * f)), h = Math.max(8, Math.round(h0 * f));
  let small = downsample(data, w0, h0, w, h);
  let px = blur(small, w, h);
  for (let i = 0; i < 2; i++) {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let p = 0; p < w * h; p++) { rgba[p * 4] = px[p] & 255; rgba[p * 4 + 1] = (px[p] >> 8) & 255; rgba[p * 4 + 2] = (px[p] >> 16) & 255; }
    px = blur(rgba, w, h);
  }
  let s = 3;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const K = 5, centers = seedCenters(px, K, rand);
  let labels = kmeansCPU(px, centers, K, 20);
  for (let i = 0; i < 3; i++) labels = majority(labels, w, h, K);
  labels = absorbSmall(labels, w, h, Math.round(w * h * 0.0025));
  return labelLines(labels, w, h, K, width, height).sort((a, b) => a.cx - b.cx);
}

/**
 * Outlines of the scene's shapes (the merged regions cut at K), for an underdrawing that follows the
 * paint order: the region labels are sampled down to at most 340 px, cleaned like the posterized sketch,
 * and traced. Each line keeps its shape's label.
 */
function shapeOutlines(comp, w0, h0, labelOfComp, K, width, height) {
  const f = Math.min(1, 340 / Math.max(w0, h0));
  const w = Math.max(8, Math.round(w0 * f)), h = Math.max(8, Math.round(h0 * f));
  let labels = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const L = labelOfComp[comp[Math.min(h0 - 1, Math.floor(((y + 0.5) * h0) / h)) * w0 + Math.min(w0 - 1, Math.floor(((x + 0.5) * w0) / w))]];
    labels[y * w + x] = L >= 0 ? L : x ? labels[y * w + x - 1] : 0;
  }
  for (let i = 0; i < 2; i++) labels = majority(labels, w, h, K);
  labels = absorbSmall(labels, w, h, Math.round(w * h * 0.0025));
  return labelLines(labels, w, h, K, width, height);
}

/** Label grid → charcoal lines: each label's loops simplified, Chaikin-smoothed, cut at the canvas edge. */
function labelLines(labels, w, h, K, width, height) {
  const loops = traceLoops(labels, w, h, K);
  const W = w + 1, cache = new Map();
  const junction = (v) => isJunction(labels, w, h, v % W, (v - (v % W)) / W);
  const kx = width / w, ky = height / h, lines = [];
  loops.forEach((ls, label) => { for (const loop of ls) {
    const ids = simplifyLoop(loop, junction, W, 1.2, cache);
    if (ids.length < 3) continue;
    let pts = ids.map((v) => [(v % W) * kx, ((v - (v % W)) / W) * ky]);
    for (let r = 0; r < 2; r++) {
      const next = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        next.push([0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]], [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]);
      }
      pts = next;
    }
    const m = 3, inside = pts.map(([x, y]) => x > m && x < width - m && y > m && y < height - m);
    let runs;
    if (inside.every(Boolean)) runs = [[pts, "Z"]];
    else {
      const k = inside.indexOf(false), cur = [];
      runs = [];
      for (let i = 0; i < pts.length; i++) {
        const j = (k + i) % pts.length;
        if (inside[j]) cur.push(pts[j]);
        else if (cur.length) { runs.push([cur.splice(0), ""]); }
      }
      if (cur.length) runs.push([cur, ""]);
    }
    for (const [run, close] of runs) {
      let len = 0;
      for (let i = 1; i < run.length; i++) len += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]);
      if (run.length < 2 || len < 40 * width / 1000) continue;
      const d = "M" + run.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join("L") + close;
      lines.push({ cx: run.reduce((a, p) => a + p[0], 0) / run.length / width, d, label });
    }
  } });
  return lines;
}

/**
 * Foveation: the picture blended toward a blurred copy wherever the focus weight is low, so the periphery
 * traces into fewer, larger patches and the focus keeps its detail.
 */
function foveate(image, focus) {
  const { width: w, height: h, data } = image, r = Math.max(2, Math.round(Math.max(w, h) / 160));
  let a = new Float32Array(w * h * 3), b = new Float32Array(w * h * 3);
  for (let p = 0; p < w * h; p++) for (let c = 0; c < 3; c++) a[p * 3 + c] = data[p * 4 + c];
  for (let pass = 0; pass < 3; pass++) for (const horiz of [true, false]) {  // three box blurs ≈ a Gaussian
    const n = horiz ? w : h, m = horiz ? h : w;
    for (let j = 0; j < m; j++) for (let c = 0; c < 3; c++) {
      const at = (i) => 3 * (horiz ? j * w + i : i * w + j) + c;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += a[at(Math.min(n - 1, Math.max(0, i)))];
      for (let i = 0; i < n; i++) {
        b[at(i)] = sum / (2 * r + 1);
        sum += a[at(Math.min(n - 1, i + r + 1))] - a[at(Math.max(0, i - r))];
      }
    }
    [a, b] = [b, a];
  }
  const out = new Uint8ClampedArray(data);
  for (let p = 0; p < w * h; p++) {
    const k = 0.3 + 0.7 * Math.min(1, Math.max(0, focus[p]));  // keep some of the sharp picture everywhere
    for (let c = 0; c < 3; c++) out[p * 4 + c] = k * data[p * 4 + c] + (1 - k) * a[p * 3 + c];
  }
  return { width: w, height: h, data: out };
}

// ---------- color and shape grouping ----------

const hex2rgb = (h) => { h = h.replace("#", ""); if (h.length === 3) h = [...h].map((x) => x + x).join(""); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const gam = (u) => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);
/** sRGB hex → OKLab, where distances and shifts follow what the eye sees. */
function toLab(hx) {
  const [r, g, b] = hex2rgb(hx).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function toHex([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return "#" + rgb.map((v) => Math.round(255 * gam(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, "0")).join("");
}

/**
 * Shapes: neighbouring regions merged bottom-up (Ward linkage over depth and OKLab color, only across
 * shared borders) until `atoms` shapes remain, then merged on to one, recording each merge. Paths carry
 * their atom (s#); a page cuts the recorded merges at any count from `atoms` down to 1.
 */
function shapeAtoms(regions, adj, count, atoms = 32, depthW = 3) {
  const n = regions.length, idx = new Int32Array(count).fill(-1), D = 4;
  regions.forEach((r, i) => (idx[r.id] = i));
  const A = new Float64Array(n), F = new Float64Array(n * D);
  regions.forEach((r, i) => {
    const L = toLab(r.color), f = [r.near === r.near ? r.near * depthW : 0, L[0], L[1], L[2]];
    A[i] = r.area;
    for (let j = 0; j < D; j++) F[i * D + j] = f[j] * r.area;
  });
  const nb = Array.from({ length: n }, () => new Set());
  for (const k of adj.keys()) {
    const a = idx[Math.floor(k / count)], b = idx[k % count];
    if (a >= 0 && b >= 0 && a !== b) { nb[a].add(b); nb[b].add(a); }
  }
  const cost = (a, b) => {
    let s = 0;
    for (let j = 0; j < D; j++) { const d = F[a * D + j] / A[a] - F[b * D + j] / A[b]; s += d * d; }
    return ((A[a] * A[b]) / (A[a] + A[b])) * s;
  };
  // binary min-heap of [cost, a, b, version a, version b]
  const heap = [], ver = new Uint32Array(n), alive = new Uint8Array(n).fill(1);
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; } heap[i] = e; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; }
      heap[i] = last;
    }
    return top;
  };
  for (let a = 0; a < n; a++) for (const b of nb[a]) if (a < b) push([cost(a, b), a, b, 0, 0]);
  const mem = Array.from({ length: n }, (_, i) => [i]);
  let segs = n, atomOfSeg = null, nAtoms = 0;
  const merges = [], atomOf = new Int32Array(n);
  const assign = () => {
    const live = [];
    for (let i = 0; i < n; i++) if (alive[i]) live.push(i);
    live.sort((a, b) => F[a * D] / A[a] - F[b * D] / A[b] || A[b] - A[a]);  // far first
    atomOfSeg = new Int32Array(n).fill(-1);
    live.forEach((sg, k) => { atomOfSeg[sg] = k; for (const r of mem[sg]) atomOf[r] = k; });
    nAtoms = live.length;
  };
  if (segs <= atoms) assign();
  while (heap.length && segs > 1) {
    let [, a, b, va, vb] = pop();
    if (!alive[a] || !alive[b] || ver[a] !== va || ver[b] !== vb) continue;
    if (mem[a].length < mem[b].length) [a, b] = [b, a];
    if (atomOfSeg) merges.push([atomOfSeg[a], atomOfSeg[b]]);
    A[a] += A[b];
    for (let j = 0; j < D; j++) F[a * D + j] += F[b * D + j];
    for (const r of mem[b]) mem[a].push(r);
    mem[b] = null; alive[b] = 0; ver[a]++;
    for (const x of nb[b]) { if (x === a) continue; nb[x].delete(b); nb[x].add(a); nb[a].add(x); }
    nb[a].delete(b); nb[b] = null;
    for (const x of nb[a]) push([cost(a, x), a, x, ver[a], ver[x]]);
    if (--segs === atoms) assign();
  }
  if (!atomOfSeg) assign();
  return { atomOf, atoms: nAtoms, merges };
}

// ---------- the scene ----------

const CANVAS = "#ebe3d0", CHARCOAL = "#4a3f35";

/**
 * @param {ImageData} image
 * @param {{K?: number, loop?: number, width?: number, device?: GPUDevice|null, title?: string,
 *          depth?: ArrayLike<number>|null, hold?: boolean, shapes?: "traced"|"fit"|"ellipse"|"rect"|"triangle", fit?: number}} opts
 *   shapes: draw each patch as traced (default), as the ellipse or rectangle with its mean and covariance,
 *   as the largest triangle on its hull (grown toward its area), or "fit": the best of the three where it
 *   covers the patch at least `fit` well (IoU, default 0.6), traced elsewhere.
 *   hold: play once and stop on the finished painting (no fall, no erase, no loop).  depth: one value per pixel of `image`, larger = nearer.
 *   With a depth map, patches are painted far to near (the order a painter, or an image-to-SVG model, uses);
 *   without one, big forms first and then a left-to-right sweep.
 * @returns {Promise<{svg: string, still: string, stats: object}>}  still: the finished picture, no animation
 */
export async function selfPainting(image, opts = {}) {
  const { K = 40, loop = 34, width = 1000, device = null, title = "A picture painting itself", depth = null, hold = false, shapes = "traced", fit = 0.6, focus = null, soften = true } = opts;
  // Order: "depth" (far to near), "focus" (periphery to focus) or "sweep" (big forms, then left to right).
  const orderBy = opts.order === "focus" && focus ? "focus" : (opts.order ?? (depth ? "depth" : "sweep")) === "depth" && depth ? "depth" : "sweep";
  const t0 = performance.now();
  const { width: w, height: h } = image;
  const height = Math.round((h * width) / w);
  const sx = width / w, sy = height / h;
  const D = loop, z = D / 34;  // every beat scales with the loop length
  const B = { sketch: 0.3, sketched: 3.2, paint: 2, painted: 17, fall: 24, fallen: 30.5, erase: 30.7, erased: 32.7 };
  for (const k in B) B[k] *= z;
  const fifth = (t) => Math.round(t * 5) / 5;
  const tenth = (t) => Math.round(t * 10) / 10;
  const end = hold ? fifth(B.painted + 0.5 * z) : D;  // the animation's length: one pass to the finish, or the loop

  const minArea = Math.max(6, Math.round((w * h) / 25000));
  const traced = focus && soften ? foveate(image, focus) : image;
  const { regions, junction, W, adj, count, comp } = await traceRegions(traced, { K, minArea, device, eps: 1, seed: 1, depth, focus });
  const tTrace = performance.now();
  const sh = shapeAtoms(regions, adj, count);
  regions.forEach((r, i) => (r.atom = sh.atomOf[i]));
  // Which drawing each patch gets: t (traced), e (ellipse) or r (rectangle).
  const FIT = fit;  // the overlap (IoU) a primitive needs to replace a traced patch in "fit" mode
  for (const r of regions) {
    const iou = { e: r.iouE, r: r.iouR, v: r.iouT };
    if (shapes === "fit") {
      const best = ["e", "r", "v"].reduce((a, b) => (iou[b] > iou[a] ? b : a));
      r.kind = iou[best] >= FIT ? best : "t";
    } else r.kind = { ellipse: "e", rect: "r", triangle: "v" }[shapes] || "t";
    // A big, sprawling patch makes a primitive far larger than itself that buries its neighbours: keep it traced.
    if (shapes !== "fit" && r.kind !== "t" && r.area > 300 && iou[r.kind] < 0.5) r.kind = "t";
  }
  const tShapes = performance.now();

  const colors = [...new Set(regions.map((r) => r.color))];
  const cidx = new Map(colors.map((c, i) => [c, i]));
  const sheet = new Sheet(end, "m"), sketchSheet = new Sheet(end, "s");
  let s = 7;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);

  // Order. With depth: far to near, big forms first within a depth band, spread evenly in time by
  // rank. Without: big forms first, then a left-to-right, top-to-bottom sweep.
  const logA = regions.map((r) => Math.log(r.area + 1));
  const amin = Math.min(...logA), amax = Math.max(...logA);
  const paintSpan = B.painted - 0.7 * z - B.paint, fallSpan = B.fallen - 0.8 * z - B.fall;
  const slots = new Map();
  const byDepth = !!depth, ranked = orderBy !== "sweep";
  const orders = regions.map((r, i) => {
    const size = amax > amin ? 1 - (logA[i] - amin) / (amax - amin) : 0;
    const sweep = 0.75 * r.cx + 0.25 * r.cy;
    if (orderBy === "depth") return r.near + 0.12 * size + 0.04 * sweep + (rand() - 0.5) * 0.02;
    if (orderBy === "focus") return r.fov + 0.12 * size + 0.04 * sweep + (rand() - 0.5) * 0.02;
    return Math.min(1, Math.max(0, 0.55 * size + 0.45 * sweep + (rand() - 0.5) * 0.06));
  });
  if (ranked) {
    // Half rank, half depth value: rank alone spends most of the time on the many small sky patches
    // and crams the near objects into the last seconds; the value alone bunches the far patches.
    const lo = Math.min(...orders), hi = Math.max(...orders), n = regions.length;
    const rank = orders.map((_, i) => i).sort((a, b) => orders[a] - orders[b]), r = new Float64Array(n);
    rank.forEach((i, k) => { r[i] = n > 1 ? k / (n - 1) : 0; });
    for (let i = 0; i < n; i++) orders[i] = 0.5 * r[i] + 0.5 * (hi > lo ? (orders[i] - lo) / (hi - lo) : 0);
  }
  regions.forEach((r, i) => {
    const order = orders[i];
    const start = fifth(B.paint + order * paintSpan);
    if (!slots.has(start)) slots.set(start, []);
    slots.get(start).push([cidx.get(r.color), r]);
  });

  const DBINS = 16;  // depth bins for the d# classes
  const bin = (r) => (byDepth && r.near === r.near ? Math.min(DBINS - 1, Math.floor(r.near * DBINS)) : 0);
  // A primitive as path data in output units: the ellipse as two arcs, the rectangle as four corners.
  // Primitives grow a little when every patch is one, so neighbours overlap instead of leaving canvas between.
  const grow = (r) => (r.kind === "v" ? 1.25 : 1.12);  // triangles leave the widest gaps
  const f1 = (v) => Math.round(v * 10) / 10;
  const primD = (r) => {
    const [mx, my, co, si, ea, eb, ra, rb] = r.prim, X = (x) => f1(x * sx), Y = (y) => f1(y * sy);
    if (r.kind === "e") {
      const a = ea * grow(r), b = eb * grow(r), deg = f1((Math.atan2(si, co) * 180) / Math.PI);
      const x1 = mx + a * co, y1 = my + a * si, x2 = mx - a * co, y2 = my - a * si, arc = `${f1(a * sx)} ${f1(b * sy)} ${deg} 1 0`;
      return `M${X(x1)} ${Y(y1)}A${arc} ${X(x2)} ${Y(y2)}A${arc} ${X(x1)} ${Y(y1)}Z`;
    }
    if (r.kind === "v") {
      const t = r.tri, gx = (t[0] + t[2] + t[4]) / 3, gy = (t[1] + t[3] + t[5]) / 3;
      return "M" + [0, 2, 4].map((i) => `${X(gx + (t[i] - gx) * grow(r))} ${Y(gy + (t[i + 1] - gy) * grow(r))}`).join("L") + "Z";
    }
    const a = ra * grow(r), b = rb * grow(r), pts = [[a, b], [-a, b], [-a, -b], [a, -b]];
    return "M" + pts.map(([u, v]) => `${X(mx + u * co - v * si)} ${Y(my + u * si + v * co)}`).join("L") + "Z";
  };
  // Every path carries its color (c#), its depth bin (d#, 0 = farthest of DBINS) and its shape atom (s#),
  // so a page can regroup and recolor layers with CSS alone. Without depth, every patch is in bin 0.
  const pathsByColor = (items) => {
    const by = new Map();
    for (const [c, r] of items) {
      const k = `${c} ${bin(r)} ${r.atom} ${r.kind === "t" ? "t" : "p"}`;
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(r);
    }
    return [...by].map(([k, rs]) => {
      const [c, b, a, kind] = k.split(" ");
      const cls = `c${c} d${b} s${a}`;
      if (kind === "p") return `<path class="${cls}" fill-rule="nonzero" d="${rs.map(primD).join("")}"/>`;
      return `<path class="${cls}" d="${curvedPathData(rs.flatMap((r) => r.loops), junction, W, sx, sy, 0)}"/>`;
    });
  };
  // Area per (color, depth bin, shape atom), for layer panels: { "c b s": pixels }.
  const areas = {};
  for (const r of regions) { const k = `${cidx.get(r.color)} ${bin(r)} ${r.atom}`; areas[k] = (areas[k] || 0) + r.area; }

  const fills = [];
  for (const start of [...slots.keys()].sort((a, b) => a - b)) {
    const drop = fifth(B.fall + ((start - B.paint) / paintSpan) * fallSpan);
    // Inherited properties only (fill/stroke opacity, stroke width): an
    // animated opacity or transform makes the browser composite each group as
    // its own layer on every frame, which cost 5x the frame time in testing.
    const dab = new Motion({ "fill-opacity": 0, "stroke-opacity": 0, "stroke-width": 9 }).at(start)
      .to(0.9 * z, "out", { "fill-opacity": 1, "stroke-opacity": 1, "stroke-width": 1 });
    if (!hold) dab.at(drop).to(0.8 * z, "in", { "fill-opacity": 0, "stroke-opacity": 0, "stroke-width": 0 });
    fills.push(`<g class="${sheet.cls(dab)}">`, ...pathsByColor(slots.get(start)), "</g>");
  }

  // The underdrawing follows the paint order. With depth or focus it outlines the scene's shapes (cut at
  // 20) and draws them in that order, far ones or peripheral ones first; with the sweep it draws the
  // edges of a soft 5-color posterization from left to right.
  let lines, when;
  if (ranked) {
    const N = 20, up = Array.from({ length: sh.atoms }, (_, i) => i), find = (i) => (up[i] === i ? i : (up[i] = find(up[i])));
    let roots = sh.atoms;
    for (const [i, j] of sh.merges) { if (roots <= N) break; const a = find(i), b = find(j); if (a !== b) { up[b] = a; roots--; } }
    const ids = new Map(), labelOfComp = new Int32Array(count).fill(-1), key = [], wt = [];
    regions.forEach((r, i) => {
      const root = find(r.atom);
      if (!ids.has(root)) { ids.set(root, ids.size); key.push(0); wt.push(0); }
      const L = ids.get(root);
      labelOfComp[r.id] = L; key[L] += orders[i] * r.area; wt[L] += r.area;
    });
    const rankOf = key.map((k, L) => k / wt[L]), sorted = rankOf.map((_, L) => L).sort((a, b) => rankOf[a] - rankOf[b]);
    const pos = new Float64Array(ids.size);
    sorted.forEach((L, k) => (pos[L] = ids.size > 1 ? k / (ids.size - 1) : 0));
    lines = shapeOutlines(comp, w, h, labelOfComp, ids.size, width, height);
    when = (l) => pos[l.label];
  } else {
    lines = await underdrawing(image, width, height, device);
    when = (l) => l.cx;
  }
  lines.sort((a, b) => when(a) - when(b) || a.cx - b.cx);
  const sketches = lines.map((l) => {
    const t = when(l), d = l.d;
    const start = tenth(B.sketch + t * (B.sketched - 1.2 * z - B.sketch) + rand() * 0.3 * z);
    const gone = tenth(B.erase + t * (B.erased - 0.6 * z - B.erase));
    const line = new Motion({ "stroke-dashoffset": 1 }).at(start).to(1.0 * z, "inOut", { "stroke-dashoffset": 0 });
    if (!hold) line.at(gone).to(0.6 * z, "in", { "stroke-dashoffset": -1 });
    return `<path class="${sketchSheet.cls(line)}" d="${d}" pathLength="1"/>`;
  });

  // The finished picture alone: every region at rest, one path per color.
  const stillPaths = pathsByColor([...slots.values()].flat());

  const esc = (t) => t.replace(/[<&"]/g, (ch) => ({ "<": "&lt;", "&": "&amp;", '"': "&quot;" })[ch]);
  const css = [
    colors.map((c, i) => `.c${i}{fill:${c};stroke:${c}}`).join(""),
    `#v,:where(#v *){animation-duration:${n3(end)}s;animation-iteration-count:${hold ? 1 : "infinite"};animation-fill-mode:both;animation-timing-function:linear}`,
    `#k path{fill:none;stroke:${CHARCOAL};stroke-width:${n3(1.4 * width / 1000)};stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1 1;opacity:.7}`,
    sheet.css(), sketchSheet.css(),
    `@media (prefers-reduced-motion:reduce){#v *{animation:none!important}#k{display:none}}`,
  ].join("\n");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" id="v" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="t">
<title id="t">${esc(title)}</title>
<style><![CDATA[
${css}
]]></style>
<rect width="${width}" height="${height}" fill="${CANVAS}"/>
<g id="k">
${sketches.join("\n")}
</g>
<g id="f" fill-rule="evenodd" stroke-width="1" stroke-linejoin="round">
${fills.join("\n")}
</g>
</svg>
`;
  const still = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="t">
<title id="t">${esc(title.replace(/, painting itself$/, ""))}</title>
<style>${colors.map((c, i) => `.c${i}{fill:${c};stroke:${c}}`).join("")}</style>
<g fill-rule="evenodd" stroke-width="1" stroke-linejoin="round">
${stillPaths.join("\n")}
</g>
</svg>
`;
  return {
    svg, still, layers: { colors, bins: byDepth ? DBINS : 1, areas, atoms: sh.atoms, merges: sh.merges },
    stats: {
      backend: device ? "webgpu" : "js", order: orderBy, outline: ranked ? "shapes" : "posterized", foveated: !!(focus && soften), hold, duration: end, w, h, K, regions: regions.length, colors: colors.length,
      slots: slots.size, sketchLines: sketches.length,
      keyframes: sheet.frames.size + sketchSheet.frames.size, bytes: svg.length,
      shapes, kinds: regions.reduce((o, r) => ((o[r.kind] = (o[r.kind] || 0) + 1), o), {}),
      ms: { trace: Math.round(tTrace - t0), shapes: Math.round(tShapes - tTrace), total: Math.round(performance.now() - t0) },
    },
  };
}
