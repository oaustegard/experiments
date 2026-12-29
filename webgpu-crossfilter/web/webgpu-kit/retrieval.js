// Retrieval ops for WebGPU (kernel library step 6): exact k-nearest neighbours by dot product, a
// multi-pass top-k over score rows, an exclusive prefix scan over any monoid, an LSD radix sort and a
// histogram, with the device limits each of them needs. Unlike kernels.js
// these are not SeqEngine steps: each is WGSL plus, where it takes several dispatches, a planner that
// returns the dispatch list [pipeline, bindGroup, workgroups] for the caller to record (the bridge
// jobs put timestamp writes around them). Sources: embeddinggemma2-webgpu-tail/web/tail.js (top-k)
// and gpu-bridge/jobs/{knn,knngraph,scan,sort}; the moved shaders are byte-identical to them.

// Compile `code` and one compute pipeline per entry point (layout "auto"); a WGSL error names its line.
// Pipeline creation runs inside a validation error scope as well as under createComputePipelineAsync,
// which Chromium rejects with a GPUPipelineError: an implementation that only reports the error through
// the scope would otherwise hand back a pipeline that silently drops every dispatch. A shader over the
// device's maxComputeWorkgroupStorageSize fails here, and the message carries both byte counts.
export async function compile(dev, code, entries = ["main"]) {
  const m = dev.createShaderModule({ code });
  const errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === "error");
  if (errs.length) throw new Error("WGSL: " + errs.map((x) => `${x.lineNum}:${x.linePos} ${x.message}`).join("; "));
  dev.pushErrorScope("validation");
  const made = await Promise.allSettled(entries.map((e) => dev.createComputePipelineAsync({ layout: "auto", compute: { module: m, entryPoint: e } })));
  const scoped = await dev.popErrorScope();
  const failed = made.find((r) => r.status === "rejected");
  if (failed || scoped) throw new Error("pipeline: " + (failed?.reason?.message ?? scoped.message));
  return made.map((r) => r.value);
}

// ---- device limits -------------------------------------------------------------------------
// WebGPU grants a device the spec's default limits unless requestDevice asks for more, and several ops
// here need more: the radix sort's scatter wants 17,408 bytes of workgroup memory against a 16,384-byte
// default, and knnWGSL's footprint grows with D, K and the workgroup size (at D 768, K 11, 256 lanes it
// is 36,864). Each *Shared below is that generator's workgroup-memory footprint in bytes, each *Limits
// wraps it as a requiredLimits entry, and requiredLimits() merges several and checks them against an
// adapter. A generator given `limits` checks itself at generation time instead of failing at compile.
export const DEFAULT_LIMITS = { maxComputeWorkgroupStorageSize: 16384, maxStorageBufferBindingSize: 134217728 };

// knnWGSL: the query tile (QB * D f32), two K-lists per lane, and the reduction pair. f16 docs do not
// change it, since the queries in workgroup memory are always f32.
export const knnShared = ({ D, K = 10, QB = 4, WG = 256 }) => QB * D * 4 + 8 * WG * K + 8 * WG;
export const knnLimits = (o) => ({ maxComputeWorkgroupStorageSize: knnShared(o) });
export const topkShared = () => TOPK_CHUNK * 8;                       // ks + ki
export const topkLimits = () => ({ maxComputeWorkgroupStorageSize: topkShared() });
export const scanShared = ({ elemBytes = 4 } = {}) => 512 * elemBytes; // tmp
export const scanLimits = (o) => ({ maxComputeWorkgroupStorageSize: scanShared(o) });
export const sortShared = () => 4096 * 4 + 256 * 4;                   // scatter's loc + part
export const sortLimits = () => ({ maxComputeWorkgroupStorageSize: Math.max(sortShared(), scanShared()) });
export const histShared = ({ BINS = 256, staged = true } = {}) => (staged ? BINS * 4 : 0);
export const histLimits = (o) => ({ maxComputeWorkgroupStorageSize: histShared(o) });

// Merge limit requests into one object for requestDevice({ requiredLimits }), each key at the largest
// value asked for. With an adapter, a limit it cannot grant throws here, naming both numbers, rather
// than making requestDevice reject with a bare OperationError. Only what is needed is requested, so a
// device is not pushed above its defaults for a limit no kernel in the plan uses.
//
//   const want = requiredLimits(adapter, knnLimits({ D, K, WG }), sortLimits());
//   const device = await adapter.requestDevice({ requiredLimits: want });
export function requiredLimits(adapter, ...wants) {
  const need = {};
  for (const w of wants) for (const [k, v] of Object.entries(w ?? {})) need[k] = Math.max(need[k] ?? 0, v);
  const have = adapter?.limits;
  if (have) {
    for (const [k, v] of Object.entries(need)) {
      const lim = have[k];
      if (typeof lim === "number" && v > lim) throw new Error(`requiredLimits: ${k} ${v} needed, this adapter's maximum is ${lim}`);
    }
  }
  return need;
}

// The largest power-of-two workgroup whose kNN footprint fits `bytes`, or 0 when even minWG does not.
// A caller that cannot choose D or K (both fixed by the model) picks WG with this and passes it on.
export function knnWorkgroup(bytes, { D, K = 10, QB = 4, maxWG = 256, minWG = 16 } = {}) {
  for (let wg = maxWG; wg >= minWG; wg >>= 1) if (knnShared({ D, K, QB, WG: wg }) <= bytes) return wg;
  return 0;
}

// Split n docs of D values into windows that each fit one storage binding, for a kNN over a doc matrix
// larger than maxStorageBufferBindingSize (55,314 x 768 f32 is 169.9 MB against a 128 MiB default).
// Returns { rowBytes, rows, windows: [{ row0, rows, bytes }] }; maxWindowRows forces smaller windows.
// Each window is run as its own dispatch over the same queries, and mergeKnn folds its lists together.
export function planKnnWindows({ n, D, f16 = false, limits = DEFAULT_LIMITS, maxWindowRows = 0 }) {
  const rowBytes = D * (f16 ? 2 : 4);
  const cap = Math.min(limits.maxStorageBufferBindingSize ?? Infinity, limits.maxBufferSize ?? Infinity);
  let rows = Math.floor(cap / rowBytes);
  if (maxWindowRows) rows = Math.min(rows, maxWindowRows);
  rows = Math.min(n, rows);
  if (rows < 1) throw new Error(`planKnnWindows: one doc row is ${rowBytes} B, over this device's ${cap} B binding limit`);
  const windows = [];
  for (let row0 = 0; row0 < n; row0 += rows) {
    const r = Math.min(rows, n - row0);
    windows.push({ row0, rows: r, bytes: r * rowBytes });
  }
  return { rowBytes, rows, windows };
}

// Running top-K lists for nq queries, to fold windows into: scores -Infinity, indices 0xffffffff.
export const mergeKnnInit = (nq, K) => ({ idx: new Uint32Array(nq * K).fill(0xffffffff), score: new Float32Array(nq * K).fill(-Infinity) });

// Fold one window's [nq, K] lists (as knnWGSL wrote them, doc indices local to the window) into `acc`.
// Ordering matches the kernel's: higher score first, lower doc index on an exact tie. A doc is in one
// window only, so no index can arrive twice.
export function mergeKnn(acc, { idx, score, row0 = 0, nq, K }) {
  for (let q = 0; q < nq; q++) {
    const b = q * K;
    for (let c = 0; c < K; c++) {
      const j = row0 + idx[b + c], s = score[b + c];
      if (s < acc.score[b + K - 1] || (s === acc.score[b + K - 1] && j > acc.idx[b + K - 1])) continue;
      let p = K - 1;
      while (p > 0 && (s > acc.score[b + p - 1] || (s === acc.score[b + p - 1] && j < acc.idx[b + p - 1]))) {
        acc.score[b + p] = acc.score[b + p - 1]; acc.idx[b + p] = acc.idx[b + p - 1]; p--;
      }
      acc.score[b + p] = s; acc.idx[b + p] = j;
    }
  }
  return acc;
}

const STORAGE = () => GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
const uniform = (dev, words) => {
  const u = dev.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(u, 0, new Uint32Array([...words, 0, 0, 0, 0].slice(0, 4)));
  return u;
};
// bufs: buffers for bindings 0, 1, ... in order, or [binding, buffer] pairs where an entry point skips one.
const bind = (dev, pipe, bufs) => dev.createBindGroup({ layout: pipe.getBindGroupLayout(0),
  entries: bufs.map((b, i) => (Array.isArray(b) ? { binding: b[0], resource: { buffer: b[1] } } : { binding: i, resource: { buffer: b } })) });

// ---- k nearest neighbours ------------------------------------------------------------------------
// One fused kernel: each workgroup takes QB queries, streams every doc once (vec4 loads), keeps a
// per-thread top-K per query, then merges the WG thread lists with a tree argmax. Bindings: docs
// [n, D] (f32, or f16 with f16: true), queries [nq, D] f32, outIdx and outScore [nq, K], uniform
// P { n, q0 } (q0: first query row of this dispatch). excludeSelf skips doc j == query row, for a
// kNN graph where queries and docs are the same buffer. Dispatch nq / QB workgroups.
//
// `limits` (a GPUDevice's `limits`, or any object with maxComputeWorkgroupStorageSize) checks the
// shader's workgroup memory against the device here, where the parameters are still in hand, instead
// of leaving it to compile(); `fitWG: true` lowers WG to the largest that fits rather than throwing.
export const knnWGSL = ({ D, K = 10, QB = 4, WG = 256, f16 = false, excludeSelf = false, limits = null, fitWG = false }) => {
  if (limits) {
    const have = limits.maxComputeWorkgroupStorageSize ?? DEFAULT_LIMITS.maxComputeWorkgroupStorageSize;
    if (knnShared({ D, K, QB, WG }) > have) {
      const fit = knnWorkgroup(have, { D, K, QB, maxWG: WG });
      if (fitWG && fit) WG = fit;
      else throw new Error(`knnWGSL: D=${D} K=${K} QB=${QB} WG=${WG} needs ${knnShared({ D, K, QB, WG })} B of workgroup storage, this device grants ${have} B. ` +
        (fit ? `Request maxComputeWorkgroupStorageSize >= ${knnShared({ D, K, QB, WG })} (requiredLimits(adapter, knnLimits({ D: ${D}, K: ${K}, QB: ${QB}, WG: ${WG} }))), or pass WG: ${fit} (${knnShared({ D, K, QB, WG: fit })} B) or fitWG: true.`
             : `Even ${16} lanes need ${knnShared({ D, K, QB, WG: 16 })} B: lower K or D.`));
    }
  }
  return /* wgsl */ `${f16 ? "enable f16;" : ""}
const K: u32 = ${K}u; const QB: u32 = ${QB}u; const WG: u32 = ${WG}u; const DV: u32 = ${D / 4}u;
struct P { n: u32, q0: u32 }
@group(0) @binding(0) var<storage, read> docs: array<${f16 ? "vec4<f16>" : "vec4f"}>;
@group(0) @binding(1) var<storage, read> qs: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> outIdx: array<u32>;
@group(0) @binding(3) var<storage, read_write> outScore: array<f32>;
@group(0) @binding(4) var<uniform> p: P;
var<workgroup> qsh: array<vec4f, ${QB * D / 4}>;
var<workgroup> cs: array<f32, ${WG * K}>;
var<workgroup> ci: array<u32, ${WG * K}>;
var<workgroup> rv: array<f32, ${WG}>;
var<workgroup> rt: array<u32, ${WG}>;
@compute @workgroup_size(${WG})
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  let q0 = p.q0 + w.x * QB;
  for (var i = t; i < QB * DV; i += WG) { qsh[i] = qs[q0 * DV + i]; }
  workgroupBarrier();
  var bs: array<f32, ${QB * K}>;
  var bi: array<u32, ${QB * K}>;
  for (var i = 0u; i < QB * K; i++) { bs[i] = -1e30; bi[i] = 0u; }
  for (var j = t; j < p.n; j += WG) {
    var acc = vec4f(0.0);
    for (var d = 0u; d < DV; d++) {
      let x = vec4f(docs[j * DV + d]);
      acc += vec4f(dot(x, qsh[d]), dot(x, qsh[DV + d]), dot(x, qsh[2u * DV + d]), dot(x, qsh[3u * DV + d]));
    }
    for (var q = 0u; q < QB; q++) {${excludeSelf ? `
      if (j == q0 + q) { continue; }   // a point is not its own neighbour` : ""}
      let s = acc[q];
      let base = q * K;
      if (s > bs[base + K - 1u]) {
        var pos = K - 1u;
        loop {
          if (pos == 0u) { break; }
          if (bs[base + pos - 1u] >= s) { break; }
          bs[base + pos] = bs[base + pos - 1u]; bi[base + pos] = bi[base + pos - 1u];
          pos = pos - 1u;
        }
        bs[base + pos] = s; bi[base + pos] = j;
      }
    }
  }
  for (var q = 0u; q < QB; q++) {
    for (var k = 0u; k < K; k++) { cs[t * K + k] = bs[q * K + k]; ci[t * K + k] = bi[q * K + k]; }
    var h = 0u;
    workgroupBarrier();
    for (var k = 0u; k < K; k++) {
      if (h < K) { rv[t] = cs[t * K + h]; } else { rv[t] = -1e30; }
      rt[t] = t;
      workgroupBarrier();
      for (var s = WG / 2u; s > 0u; s = s >> 1u) {
        if (t < s && rv[t + s] > rv[t]) { rv[t] = rv[t + s]; rt[t] = rt[t + s]; }
        workgroupBarrier();
      }
      let win = rt[0];
      workgroupBarrier();
      if (t == win) {
        outScore[(q0 + q) * K + k] = cs[t * K + h];
        outIdx[(q0 + q) * K + k] = ci[t * K + h];
        h = h + 1u;
      }
    }
    workgroupBarrier();
  }
}`;
};

// ---- top-k over score rows -----------------------------------------------------------------------
// From tail.js (RemexTail.topk drives the passes): each pass keeps the best k of every chunk of
// TOPK_CHUNK pairs, so k <= 256 shrinks the input at least 4x per pass.
export const TOPK_CHUNK = 1024;
export const TOPK = /* wgsl */ `
struct TopP {
  n: u32,          // valid entries per query in the input
  in_stride: u32,  // input row stride per query
  out_stride: u32, // output row stride per query (= chunks * k)
  k: u32,
  implicit: u32,   // 1: index = position in the row (pass 1)
  pad0: u32,
  pad1: u32,
  pad2: u32,
}
@group(0) @binding(0) var<uniform> tp: TopP;
@group(0) @binding(1) var<storage, read> sin: array<f32>;
@group(0) @binding(2) var<storage, read> iin: array<u32>;
@group(0) @binding(3) var<storage, read_write> sout: array<f32>;
@group(0) @binding(4) var<storage, read_write> iout: array<u32>;

const CH: u32 = 1024u;
var<workgroup> ks: array<f32, 1024>;
var<workgroup> ki: array<u32, 1024>;

fn before(sa: f32, ia: u32, sb: f32, ib: u32) -> bool {
  return sa > sb || (sa == sb && ia < ib);
}

@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3<u32>, @builtin(local_invocation_id) lid: vec3<u32>) {
  let tid = lid.x;
  let q = wg.y;
  let base = wg.x * CH;
  for (var t: u32 = tid; t < CH; t += 256u) {
    let p = base + t;
    if (p < tp.n) {
      ks[t] = sin[q * tp.in_stride + p];
      if (tp.implicit != 0u) {
        ki[t] = p;
      } else {
        ki[t] = iin[q * tp.in_stride + p];
      }
    } else {
      ks[t] = bitcast<f32>(0xff7fffffu);   // -FLT_MAX
      ki[t] = 0xffffffffu;
    }
  }
  workgroupBarrier();

  for (var size: u32 = 2u; size <= CH; size = size << 1u) {
    for (var stride: u32 = size >> 1u; stride > 0u; stride = stride >> 1u) {
      for (var h: u32 = 0u; h < 2u; h += 1u) {
        let pr = tid + 256u * h;                       // pair 0..511
        let i = 2u * stride * (pr / stride) + pr % stride;
        let j = i + stride;
        let si = ks[i]; let ii = ki[i];
        let sj = ks[j]; let ij = ki[j];
        // blocks with (i & size) == 0 end best-first, the others worst-first; the last size is all best-first
        let want_first = (i & size) == 0u;
        if (before(sj, ij, si, ii) == want_first) {
          ks[i] = sj; ki[i] = ij;
          ks[j] = si; ki[j] = ii;
        }
      }
      workgroupBarrier();
    }
  }

  for (var t: u32 = tid; t < tp.k; t += 256u) {
    let o = q * tp.out_stride + wg.x * tp.k + t;
    sout[o] = ks[t];
    iout[o] = ki[t];
  }
}
`;

// Plan top-k of nq score rows (row q at scores[q * inStride], n valid): passes until one chunk is left.
// Returns { dispatches, scores, idx (the final [nq, k] buffers), temps (intermediates to free) }.
// Rows of fewer than k entries pad with -FLT_MAX and index 0xffffffff. pipe: compile(dev, TOPK).
export function planTopk(dev, pipe, scores, { nq, n, inStride = n, k }) {
  if (k < 1 || k > 256) throw new Error(`topk: k=${k} outside 1..256`);
  const dispatches = [], temps = [];
  let sIn = scores, iIn = scores, m = n, stride = inStride, implicit = 1, sOut, iOut;
  for (;;) {
    const chunks = Math.max(1, Math.ceil(m / TOPK_CHUNK));
    if (chunks > 65535 || nq > 65535) throw new Error("topk: grid exceeds 65535");
    const outStride = chunks * k;
    sOut = dev.createBuffer({ size: Math.max(16, nq * outStride * 4), usage: STORAGE() });
    iOut = dev.createBuffer({ size: Math.max(16, nq * outStride * 4), usage: STORAGE() });
    const u = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    dev.queue.writeBuffer(u, 0, new Uint32Array([m, stride, outStride, k, implicit, 0, 0, 0]));
    temps.push(u);
    dispatches.push([pipe, bind(dev, pipe, [u, sIn, iIn, sOut, iOut]), [chunks, nq, 1]]);
    if (chunks === 1) break;
    if (sIn !== scores) temps.push(sIn, iIn);
    sIn = sOut; iIn = iOut; m = outStride; stride = outStride; implicit = 0;
  }
  if (sIn !== scores) temps.push(sIn, iIn);
  return { dispatches, scores: sOut, idx: iOut, temps };
}

// ---- exclusive prefix scan over a monoid (Blelloch, 512 per workgroup, recursive over block sums) ----
// Entry points scanBlocks and addOffsets; bindings data (scanned in place), sums (one element per
// block), uniform P { n }. The combining operator is a parameter: a monoid is a WGSL element type, an
// identity and a combine expression in `a` and `b`, where op(a, b) means "a, then b". The scan never
// swaps those arguments, so a non-commutative operator works: composing transition functions along a
// string is a scan over (f, g) -> g after f, which is how a parser finds each byte's state.
//
//   scanWGSL()                                                            // u32 prefix sum (SCAN)
//   scanWGSL({ identity: "0u", combine: "max(a, b)" })                     // running maximum
//   scanWGSL({ type: "vec2u", identity: "vec2u(1u, 0u)",                   // affine maps x -> m*x + c,
//              combine: "vec2u(b.x * a.x, b.x * a.y + b.y)" })             //   composed left to right
//
// `decls` is WGSL placed before everything else, for a monoid that needs a struct or helper functions;
// pass `type: null` with it when the declarations define `M` themselves. An element wider than 4 bytes
// needs its size passed to planScan as `elemBytes`, which sizes the per-level block-sum buffers.
export const scanWGSL = ({ type = "u32", identity = "0u", combine = "a + b", decls = "" } = {}) => /* wgsl */ `${decls}${type ? `alias M = ${type};
` : ""}const ID: M = ${identity};
fn op(a: M, b: M) -> M { return ${combine}; }
struct P { n: u32 }
@group(0) @binding(0) var<storage, read_write> data: array<M>;
@group(0) @binding(1) var<storage, read_write> sums: array<M>;
@group(0) @binding(2) var<uniform> p: P;
var<workgroup> tmp: array<M, 512>;
@compute @workgroup_size(256) fn scanBlocks(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  let a = w.x * 512u + 2u * t;
  if (a < p.n) { tmp[2u * t] = data[a]; } else { tmp[2u * t] = ID; }
  if (a + 1u < p.n) { tmp[2u * t + 1u] = data[a + 1u]; } else { tmp[2u * t + 1u] = ID; }
  var off = 1u;
  for (var d = 256u; d > 0u; d = d >> 1u) {
    workgroupBarrier();
    if (t < d) { let ai = off * (2u * t + 1u) - 1u; let bi = off * (2u * t + 2u) - 1u; tmp[bi] = op(tmp[ai], tmp[bi]); }
    off = off * 2u;
  }
  workgroupBarrier();
  if (t == 0u) { sums[w.x] = tmp[511]; tmp[511] = ID; }
  for (var d = 1u; d < 512u; d = d * 2u) {
    off = off >> 1u;
    workgroupBarrier();
    if (t < d) { let ai = off * (2u * t + 1u) - 1u; let bi = off * (2u * t + 2u) - 1u; let v = tmp[ai]; tmp[ai] = tmp[bi]; tmp[bi] = op(tmp[bi], v); }
  }
  workgroupBarrier();
  if (a < p.n) { data[a] = tmp[2u * t]; }
  if (a + 1u < p.n) { data[a + 1u] = tmp[2u * t + 1u]; }
}
@compute @workgroup_size(256) fn addOffsets(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  let off = sums[w.x];
  let a = w.x * 512u + t;
  if (a < p.n) { data[a] = op(off, data[a]); }
  if (a + 256u < p.n) { data[a + 256u] = op(off, data[a + 256u]); }
}`;

// The u32 prefix sum, unchanged in behaviour: what callers before the monoid parameter imported.
export const SCAN = scanWGSL();

// Plan a scan of n elements in `data` in place: returns { levels, dispatches }, the dispatches in
// order (scanBlocks per level, then addOffsets back down). Buffers it creates are in levels[].sums.
// `code` compiles another monoid's shader; `elemBytes` is its element size, which sizes those buffers.
export async function scanPipelines(dev, code = SCAN) { const [scan, add] = await compile(dev, code, ["scanBlocks", "addOffsets"]); return { scan, add }; }
export function planScan(dev, { scan, add }, data, n, { elemBytes = 4 } = {}) {
  const levels = [];
  let len = n, cur = data;
  while (true) {
    const blocks = Math.ceil(len / 512);
    if (blocks > 65535) throw new Error("scan: n too large for a 1-D dispatch");
    const sums = dev.createBuffer({ size: Math.max(16, blocks * elemBytes), usage: STORAGE() }), uni = uniform(dev, [len]);
    const bufs = [cur, sums, uni];
    levels.push({ len, blocks, sums, uni, bgScan: bind(dev, scan, bufs), bgAdd: bind(dev, add, bufs) });
    if (blocks === 1) break;
    cur = sums; len = blocks;
  }
  const dispatches = levels.map((l) => [scan, l.bgScan, l.blocks]);
  for (let k = levels.length - 2; k >= 0; k--) dispatches.push([add, levels[k].bgAdd, levels[k].blocks]);
  return { levels, dispatches };
}

// ---- LSD radix sort of u32 keys, 8 passes of 4 bits -------------------------------------------------
// Per pass: per-block digit histogram, exclusive scan of the digit-major histogram (SCAN above), stable
// scatter. Entry points histogram and scatter; bindings src, dst, hist, uniform P { n, shift, nb, len }.
// scatter uses 17,408 bytes of workgroup memory, over WebGPU's 16,384-byte default: pass sortLimits()
// to requiredLimits() and that to requestDevice, or sortPipelines throws when the pipeline is built.
export const radixWGSL = (BLOCK = 1024) => /* wgsl */ `
struct P { n: u32, shift: u32, nb: u32, len: u32 }
@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<storage, read_write> hist: array<u32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> cnt: array<atomic<u32>, 16>;
@compute @workgroup_size(256) fn histogram(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  if (t < 16u) { atomicStore(&cnt[t], 0u); }
  workgroupBarrier();
  for (var k = 0u; k < 4u; k++) {
    let i = w.x * ${BLOCK}u + t * 4u + k;
    if (i < p.n) { atomicAdd(&cnt[(src[i] >> p.shift) & 15u], 1u); }
  }
  workgroupBarrier();
  if (t < 16u) { hist[t * p.nb + w.x] = atomicLoad(&cnt[t]); }
}
var<workgroup> loc: array<u32, 4096>;
var<workgroup> part: array<u32, 256>;
@compute @workgroup_size(256) fn scatter(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  var c: array<u32, 16>;
  var ks: array<u32, 4>;
  for (var d = 0u; d < 16u; d++) { c[d] = 0u; }
  for (var k = 0u; k < 4u; k++) {
    let i = w.x * ${BLOCK}u + t * 4u + k;
    if (i < p.n) { ks[k] = src[i]; c[(ks[k] >> p.shift) & 15u] += 1u; }
  }
  for (var d = 0u; d < 16u; d++) { loc[d * 256u + t] = c[d]; }
  workgroupBarrier();
  // exclusive scan of loc (digit-major, 4096 entries): 16 per thread, then a scan of the 256 partials
  var s = 0u;
  for (var j = 0u; j < 16u; j++) { let v = loc[t * 16u + j]; loc[t * 16u + j] = s; s += v; }
  part[t] = s;
  workgroupBarrier();
  for (var off = 1u; off < 256u; off = off * 2u) {
    var v = 0u;
    if (t >= off) { v = part[t - off]; }
    workgroupBarrier();
    part[t] = part[t] + v;
    workgroupBarrier();
  }
  let excl = part[t] - s;
  for (var j = 0u; j < 16u; j++) { loc[t * 16u + j] = loc[t * 16u + j] + excl; }
  workgroupBarrier();
  // this thread's start within each digit's run in the block; private, so no thread writes what another reads
  for (var d = 0u; d < 16u; d++) { c[d] = hist[d * p.nb + w.x] + loc[d * 256u + t] - loc[d * 256u]; }
  for (var k = 0u; k < 4u; k++) {
    let i = w.x * ${BLOCK}u + t * 4u + k;
    if (i < p.n) {
      let d = (ks[k] >> p.shift) & 15u;
      dst[c[d]] = ks[k];
      c[d] = c[d] + 1u;
    }
  }
}`;

// Plan a sort of n keys in A (B is scratch of the same size; 8 passes end back in A): the dispatch list.
export async function sortPipelines(dev, block = 1024) {
  const [hist, scatter] = await compile(dev, radixWGSL(block), ["histogram", "scatter"]);
  return { hist, scatter, block, ...(await scanPipelines(dev)) };
}
export function planSort(dev, P, A, B, n) {
  const nb = Math.ceil(n / P.block);
  if (nb > 65535) throw new Error("sort: n too large");
  const hist = dev.createBuffer({ size: 16 * nb * 4, usage: STORAGE() });
  const sc = planScan(dev, P, hist, 16 * nb), dispatches = [];
  for (let pass = 0; pass < 8; pass++) {
    const u = uniform(dev, [n, pass * 4, nb, 0]), [s, d] = pass % 2 === 0 ? [A, B] : [B, A];
    dispatches.push([P.hist, bind(dev, P.hist, [[0, s], [2, hist], [3, u]]), nb]);   // histogram does not use dst
    dispatches.push(...sc.dispatches);
    dispatches.push([P.scatter, bind(dev, P.scatter, [s, d, hist, u]), nb]);
  }
  return { nb, hist, scanLevels: sc.levels, dispatches };
}

// ---- histogram --------------------------------------------------------------------------------
// Counts n values into BINS bins. Each workgroup counts into workgroup atomics and adds its counts to
// the global bins once, so a skewed input costs one global atomic per bin per workgroup instead of one
// per value; `staged: false` drops that stage for a bin count too large to hold in workgroup memory
// (histShared({ BINS }) bytes), at the cost of contention. Each invocation reads PER values a workgroup
// apart, so the reads of one workgroup stay coalesced.
//
// `bin` is a WGSL expression over `v` (one value, of type `type`) and `p` (the uniform) giving a signed
// bin index; the default maps [p.lo, p.hi) linearly across the bins for f32 and takes the value itself
// for an integer type. A value outside the bins is dropped, or folded into the end bins with
// `clamp: true`. Bindings: src array<T>, bins array<atomic<u32>> (BINS entries, zeroed by the caller),
// uniform P { n, bins, gx, pad, lo, hi }. planHist records the dispatch and writes that uniform.
export const histWGSL = ({ BINS = 256, WG = 256, PER = 4, type = "f32", bin = null, clamp = false, staged = true }) => {
  const expr = bin ?? (type === "f32" ? "i32(floor((v - p.lo) * f32(p.bins) / (p.hi - p.lo)))" : "i32(v)");
  return /* wgsl */ `
const BINS: u32 = ${BINS}u; const WG: u32 = ${WG}u; const PER: u32 = ${PER}u;
struct P { n: u32, bins: u32, gx: u32, pad0: u32, lo: f32, hi: f32, pad1: f32, pad2: f32 }
@group(0) @binding(0) var<storage, read> src: array<${type}>;
@group(0) @binding(1) var<storage, read_write> bins: array<atomic<u32>>;
@group(0) @binding(2) var<uniform> p: P;${staged ? `
var<workgroup> wb: array<atomic<u32>, ${BINS}>;` : ""}
fn slot(v: ${type}) -> i32 { return ${expr}; }
@compute @workgroup_size(${WG})
fn main(@builtin(local_invocation_index) t: u32, @builtin(workgroup_id) w: vec3u) {
  let g = w.x + w.y * p.gx;${staged ? `
  for (var b = t; b < BINS; b += WG) { atomicStore(&wb[b], 0u); }
  workgroupBarrier();` : ""}
  for (var k = 0u; k < PER; k++) {
    let i = (g * PER + k) * WG + t;
    if (i < p.n) {
      var s = slot(src[i]);${clamp ? `
      s = max(0, min(i32(p.bins) - 1, s));` : ""}
      if (s >= 0 && s < i32(p.bins)) { atomicAdd(&${staged ? "wb" : "bins"}[u32(s)], 1u); }
    }
  }${staged ? `
  workgroupBarrier();
  for (var b = t; b < BINS; b += WG) {
    let c = atomicLoad(&wb[b]);
    if (c != 0u) { atomicAdd(&bins[b], c); }
  }` : ""}
}`;
};

// Plan a histogram of n values in `src` into `bins` (BINS u32s, zeroed by the caller), splitting the
// workgroup count over y past the 65535 per-dimension limit. [lo, hi) are the range the default f32
// `bin` expression maps, and are ignored by a custom one. pipe: compile(dev, histWGSL({ ... })).
export function planHist(dev, pipe, src, bins, { n, BINS = 256, WG = 256, PER = 4, lo = 0, hi = 1 }) {
  const per = WG * PER, g = Math.ceil(n / per);
  const gx = g <= 65535 ? g : 65535, gy = Math.ceil(g / gx);
  const u = dev.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  dev.queue.writeBuffer(u, 0, new Uint32Array([n, BINS, gx, 0]));
  dev.queue.writeBuffer(u, 16, new Float32Array([lo, hi, 0, 0]));
  return { dispatches: [[pipe, bind(dev, pipe, [src, bins, u]), [gx, gy, 1]]], temps: [u], groups: [gx, gy] };
}

// Record a dispatch list into one compute pass each (what the jobs do) or all in one pass.
export function record(enc, dispatches) {
  for (const [pipe, bg, groups] of dispatches) {
    const pass = enc.beginComputePass();
    pass.setPipeline(pipe); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(...[groups].flat()); pass.end();
  }
}
