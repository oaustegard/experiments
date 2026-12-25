// PP-DocLayoutV4 (PaddlePaddle/PP-DocLayoutV4_onnx, patched by run/layout_onnx_webgpu.py) on onnxruntime-web:
// regions of a page with their labels, quadrilaterals and reading order, as transformers 5.25.0's
// PPDocLayoutV4ImageProcessor.post_process_object_detection gives them.
//
//   const lay = await Layout.load(ort, url, { ep: "webgpu" });     // ort = the onnxruntime-web module
//   const regions = await lay.detect(rgb, width, height);          // [{ label, score, box, quad, order }] in reading order
//
// Input: the page resized to 800 x 800 with PyTorch's bicubic (a = -0.75, no antialiasing, align_corners false),
// rounded to bytes, then x / 255, as the processor's torchvision backend does. The ONNX graph returns the top 300
// (query, class) pairs already decoded to page pixels ([class, score, 8 quad coordinates]), the query index of each
// and the two pairwise order matrices over queries; decodeReadingOrder ports the processor's reading-order decode.

export const LABELS = ["abstract", "algorithm", "aside_text", "chart", "content", "display_formula", "doc_title",
  "figure_title", "footer", "footer_image", "footnote", "formula_number", "header", "header_image", "image",
  "inline_formula", "number", "paragraph_title", "reference", "reference_content", "seal", "table", "text",
  "vertical_text", "vision_footnote"];
export const SIDE = 800;

// torch.nn.functional.interpolate(mode="bicubic", align_corners=False, antialias=False) on HWC bytes, rounded
// half to even and clamped, as the processor does for uint8 input.
export function resizeBicubicTorch(rgb, w, h, ow, oh) {
  const A = -0.75, f = Math.fround;
  const c1 = (x) => f(f(f(f(A + 2) * x) - f(A + 3)) * x * x + 1);
  const c2 = (x) => f(f(f(f(A * x) - f(5 * A)) * x + f(8 * A)) * x - f(4 * A));
  const taps = (outN, inN) => {
    const scale = f(inN / outN), idx = new Int32Array(outN * 4), wt = new Float32Array(outN * 4);
    for (let o = 0; o < outN; o++) {
      const src = f(f(scale * f(o + 0.5)) - 0.5), i0 = Math.floor(src), t = f(src - i0);
      const ws = [c2(f(t + 1)), c1(t), c1(f(1 - t)), c2(f(2 - t))];
      for (let k = 0; k < 4; k++) { idx[o * 4 + k] = Math.min(inN - 1, Math.max(0, i0 - 1 + k)); wt[o * 4 + k] = ws[k]; }
    }
    return { idx, wt };
  };
  const X = taps(ow, w), Y = taps(oh, h), out = new Uint8Array(ow * oh * 3);
  const rows = new Float32Array(4);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 4; r++) {
      const sy = Y.idx[y * 4 + r];
      let acc = 0;
      for (let k = 0; k < 4; k++) acc = f(acc + f(rgb[(sy * w + X.idx[x * 4 + k]) * 3 + c] * X.wt[x * 4 + k]));
      rows[r] = acc;
    }
    let v = 0;
    for (let r = 0; r < 4; r++) v = f(v + f(rows[r] * Y.wt[y * 4 + r]));
    let q = Math.round(v);
    if (q - v === 0.5 && q % 2) q -= 1;   // half to even
    out[(y * ow + x) * 3 + c] = Math.min(255, Math.max(0, q));
  }
  return out;
}

export function pixelTensor(rgb, w, h) {
  const img = resizeBicubicTorch(rgb, w, h, SIDE, SIDE), n = SIDE * SIDE, x = new Float32Array(3 * n);
  const inv = Math.fround(1 / 255);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) x[c * n + i] = Math.fround(img[i * 3 + c] * inv);
  return x;
}

// --- reading order (transformers PPDocLayoutV4ImageProcessor._decode_reading_order and helpers) ---------------
function findCycle(n, edges) {
  const graph = Array.from({ length: n }, () => []);
  for (const [s, t] of edges.keys()) graph[s].push(t);
  const visited = new Array(n).fill(false), onPath = new Array(n).fill(false);
  const visit = (node, path) => {
    visited[node] = true; onPath[node] = true; path.push(node);
    for (const nb of graph[node]) {
      if (!visited[nb]) { const c = visit(nb, path); if (c) return c; }
      else if (onPath[nb]) return path.slice(path.indexOf(nb));
    }
    path.pop(); onPath[node] = false;
    return null;
  };
  for (let v = 0; v < n; v++) if (!visited[v]) { const c = visit(v, []); if (c) return c; }
  return null;
}

class EdgeMap {   // insertion-ordered map keyed by [i, j]
  constructor() { this.m = new Map(); }
  set(i, j, w) { this.m.set(i * 65536 + j, [i, j, w]); }
  delete(i, j) { this.m.delete(i * 65536 + j); }
  get(i, j) { return this.m.get(i * 65536 + j)[2]; }
  *keys() { for (const [i, j] of this.m.values()) yield [i, j]; }
}

function removeCycles(n, edges) {
  for (;;) {
    const cycle = findCycle(n, edges);
    if (!cycle) return [...edges.keys()];
    let weakest = null, wv = Infinity;
    for (let k = 0; k < cycle.length; k++) {
      const a = cycle[k], b = cycle[(k + 1) % cycle.length], v = edges.get(a, b);
      if (v < wv) { wv = v; weakest = [a, b]; }
    }
    edges.delete(weakest[0], weakest[1]);
  }
}

function components(n, edges) {   // scipy connected_components(directed=False): labels by first node, BFS order
  const adj = Array.from({ length: n }, () => []);
  for (const [i, j] of edges) { adj[i].push(j); adj[j].push(i); }
  const label = new Int32Array(n).fill(-1);
  let k = 0;
  for (let s = 0; s < n; s++) {
    if (label[s] >= 0) continue;
    const stack = [s]; label[s] = k;
    while (stack.length) { const v = stack.pop(); for (const u of adj[v]) if (label[u] < 0) { label[u] = k; stack.push(u); } }
    k++;
  }
  const comps = Array.from({ length: k }, () => []);
  for (let v = 0; v < n; v++) comps[label[v]].push(v);
  return comps;
}

function topoSort(n, edges, rel) {
  const indeg = new Array(n).fill(0), graph = Array.from({ length: n }, () => []);
  for (const [i, j] of edges) { graph[i].push(j); indeg[j]++; }
  const cand = [];
  for (let v = 0; v < n; v++) if (indeg[v] === 0) cand.push(v);
  const order = [];
  while (cand.length) {
    let best;
    if (cand.length === 1) best = cand[0];
    else {
      let bs = -1;
      best = null;
      for (const c of cand) {
        let s = 0;
        for (const o of cand) if (o !== c) s += rel[c][o];
        if (s > bs || (s === bs && (best === null || c < best))) { bs = s; best = c; }
      }
    }
    cand.splice(cand.indexOf(best), 1);
    order.push(best);
    for (const nb of graph[best]) if (--indeg[nb] === 0) cand.push(nb);
  }
  if (order.length < n) { const seen = new Set(order); for (let v = 0; v < n; v++) if (!seen.has(v)) order.push(v); }
  return order;
}

// relative, successor: n x n arrays (rows of numbers) over the kept queries. Returns the rank of each.
export function decodeReadingOrder(relative, successor) {
  const n = successor.length;
  if (n <= 1) return new Array(n).fill(0);
  const edges = new EdgeMap();
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (i !== j && successor[i][j] > 0) edges.set(i, j, successor[i][j]);
  const dag = removeCycles(n, edges);
  const comps = components(n, dag);
  const sig = (x) => x >= 0 ? 1 / (1 + Math.exp(-Math.abs(x))) : Math.exp(-Math.abs(x)) / (1 + Math.exp(-Math.abs(x)));
  const rel = relative.map((row, i) => row.map((x, j) => (i === j ? 0 : sig(x))));
  const votes = new Array(n).fill(0);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) votes[j] += rel[i][j];
  const orders = comps.map((comp) => {
    if (comp.length === 1) return comp.slice();
    const nodes = comp.slice().sort((a, b) => a - b), local = new Map(nodes.map((v, k) => [v, k]));
    const le = dag.filter(([i, j]) => local.has(i) && local.has(j)).map(([i, j]) => [local.get(i), local.get(j)]);
    const ls = nodes.map((i) => nodes.map((j) => rel[i][j]));
    return topoSort(nodes.length, le, ls).map((k) => nodes[k]);
  });
  const mean = (c) => c.reduce((s, v) => s + votes[v], 0) / c.length;
  const keyed = orders.map((c, k) => ({ c, k, m: mean(c) }));
  keyed.sort((a, b) => a.m - b.m || a.k - b.k);   // Python's sort is stable
  const ranks = new Array(n).fill(0);
  let r = 0;
  for (const { c } of keyed) for (const v of c) ranks[v] = r++;
  return ranks;
}

// det: Float32Array [300 * 10]; query: index of each row; rel, succ: Float32Array [Q * Q]; Q = queries.
export function postprocess(det, query, rel, succ, Q, threshold = 0.5) {
  const rows = [];
  for (let i = 0; i < det.length / 10; i++) if (det[i * 10 + 1] >= threshold) rows.push(i);
  const uq = [...new Set(rows.map((i) => Number(query[i])))].sort((a, b) => a - b);
  const sub = (M) => uq.map((a) => uq.map((b) => M[a * Q + b]));
  const ranks = decodeReadingOrder(sub(rel), sub(succ));
  const rankOf = new Map(uq.map((q, k) => [q, ranks[k]]));
  const out = rows.map((i, k) => {
    const quad = [0, 1, 2, 3].map((p) => [det[i * 10 + 2 + p * 2], det[i * 10 + 3 + p * 2]]);
    const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1]);
    return { label: LABELS[det[i * 10]], score: det[i * 10 + 1], quad, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
             order: rankOf.get(Number(query[i])), k };
  });
  out.sort((a, b) => a.order - b.order || a.k - b.k);
  return out.map(({ k, ...r }) => r);
}

export class Layout {
  static async load(ort, url, { ep = "webgpu", onProgress, signal } = {}) {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`layout model: HTTP ${res.status}`);
    const total = +res.headers.get("content-length") || 0, reader = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; if (onProgress) onProgress(got, total); }
    const bytes = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    const lay = new Layout();
    lay.ort = ort;
    lay.sess = await ort.InferenceSession.create(bytes, { executionProviders: [ep] });
    lay.ep = ep;
    return lay;
  }

  async detect(rgb, w, h, { threshold = 0.5 } = {}) {
    const ort = this.ort, t0 = performance.now();
    const x = pixelTensor(rgb, w, h), t1 = performance.now();
    const out = await this.sess.run({
      image: new ort.Tensor("float32", x, [1, 3, SIDE, SIDE]),
      im_shape: new ort.Tensor("float32", Float32Array.of(SIDE, SIDE), [1, 2]),
      scale_factor: new ort.Tensor("float32", Float32Array.of(SIDE / h, SIDE / w), [1, 2]),
    });
    const t2 = performance.now(), names = this.sess.outputNames;
    const succ = out[names[4]], Q = succ.dims[1];
    const regions = postprocess(out[names[0]].data, out[names[2]].data, out[names[3]].data, succ.data, Q, threshold);
    regions.timing = { pre_ms: Math.round(t1 - t0), run_ms: Math.round(t2 - t1), post_ms: Math.round(performance.now() - t2) };
    return regions;
  }
}
