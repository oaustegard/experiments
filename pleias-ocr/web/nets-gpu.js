// The networks on WebGPU: the interface of nets.d.ts on webgpu-kit's ONNX executor.
//
//   const nets = await createGpuNets(base, { log, fetchBytes, budgetMB });
//     base         URL of the folder with the .onnx files (FILES below); fp32, fp16 and int8 files all work
//     log          (text) => void, called when a net is built
//     fetchBytes   async (url) => Uint8Array, to add progress or a cache; plain fetch by default
//     budgetMB     device memory to stay under, 256 by default; use 96 on phones
//   nets.memory()  {weights, states, pool, budget} in bytes, between calls, and the parts the last batch was run in
//   nets.destroy() gives the device back
//
// Memory. The budget covers everything on the device: the weights of every net loaded so far, the math caches,
// the executor's pool, and a run's own tensors. A batch whose tensors would not fit is run in parts, by rows,
// down to one row at a time. det, linenet and rel2 have no rows to split and take what they need; so do
// the math caches, 4.5 KB per row for each decoded token and for each 8 px of W.
//
// Errors. A call that fails on the device rejects with an Error whose code is
//   "tensor-too-large"  one tensor is over the adapter's limit      "out-of-memory"  the device could not allocate
//   "device-lost"       every later call fails too; create new nets
// After the first two the nets still work, so a caller can try a smaller canvas.
import { Graph } from "./webgpu-kit/onnx/graph.js";
import { Gpu, GpuGraph, POOL_LIMIT } from "./webgpu-kit/onnx/gpu.js";

export const FILES = {
  orientPage: "orient2_page.onnx", orientLine: "orient2_line.onnx", det: "det.onnx",
  routeEnc: "route_v2_enc.onnx", routePage: "route_v2_page.onnx",
  "rec:base": "rec_base.onnx", "rec:cjk": "rec_cjk.onnx", "rec:rtl": "rec_rtl.onnx",
  "rec:world": "rec_world.onnx", "rec:hw_latin": "rec_hw_latin.onnx",
  mathEnc: "math1d_v2_enc.onnx", mathStep: "math1d_v2_dec_step_kv.onnx", rel2: "rel2.onnx", linenet: "linenet_v4.onnx",
};
// Peak bytes of a run's own tensors per row and per pixel of W, over every taped call: `node run/check_nets.mjs FX --gpu
// --cost` prints the measured figures, here rounded up by about 6%.
export const ROW_COST = {
  orientLine: 420, routeEnc: 1200, "rec:base": 5800, "rec:cjk": 30700, "rec:rtl": 4200, "rec:world": 7500, "rec:hw_latin": 6100, mathEnc: 5300,
};
const EOS = 2, VOCAB = 2048;                                     // the math decoder's
const LAYERS = 3, HEADS = 8, D = 24;                             // its cache: [LAYERS, B, HEADS, P, D]
const CACHE = 2 * LAYERS * HEADS * D * 4;                        // bytes per row and position, keys and values

const count = (dims) => dims.reduce((a, b) => a * b, 1);
const f32 = (data, dims) => ({ dtype: "f32", dims, data });
const i64 = (data) => ({ dtype: "i64", dims: [data.length], data: Float64Array.from(data) });
const fail = (code, message) => Object.assign(new Error(message), { code });
const node = (op, inputs, output, attrs = {}) => ({ op, inputs, outputs: [output], attrs });

// Append nodes that join the named values, flattened, into one output: one read back per run, not one each.
function join(g, names, out) {
  g.consts.set("__flat", { dtype: "i64", dims: [1], data: Float64Array.of(-1) });
  g.append(names.flatMap((n) => [node("Cast", [n], `${n}__f`, { to: 1 }), node("Reshape", [`${n}__f`, "__flat"], `${n}__1d`)]));
  g.append([node("Concat", names.map((n) => `${n}__1d`), out, { axis: 0 })]);
}
// and the pieces again, by their lengths
function cut(t, lengths) {
  let at = 0;
  const out = lengths.map((n) => t.data.slice(at, at += n));
  if (at !== t.data.length) throw new Error(`a net returned ${t.data.length} values, not ${at}`);
  return out;
}

// What each graph computes after its own outputs, so that only small results leave the device.
const best = (lg, ids, peak) => [node("ArgMax", [lg], ids, { axis: -1, keepdims: 0 }), node("Softmax", [lg], `${lg}__p`, { axis: -1 }),
  node("ReduceMax", [`${lg}__p`], peak, { axes: [-1], keepdims: 0 })];
const REL = ["succ", "start", "same", "cell", "row", "col", "before"], REL_IDS = ["cls", "cspan", "rspan"];
function extend(name, g) {
  if (name === "det") {
    g.consts.set("__pick", i64([2, 3, 6, 7]));
    g.append([node("Gather", ["reg", "__pick"], "reg4", { axis: 1 })]);
  } else if (name.startsWith("rec:")) {
    g.append(best("lg", "ids", "peak"));
    join(g, ["ids", "peak", "ink", ...(name === "rec:base" ? ["emb"] : [])], "all");
  } else if (name === "mathStep") {
    g.append([node("Add", ["logits", "ban"], "allowed"), ...best("allowed", "ids", "peak")]);
    join(g, ["ids", "peak"], "all");
  } else if (name === "routePage") join(g, ["script", "ink", "math", "hw_page"], "all");
  else if (name === "rel2") {
    g.append(REL_IDS.map((k) => node("ArgMax", [k], `${k}_id`, { axis: -1, keepdims: 0 })));
    join(g, [...REL, ...REL_IDS.map((k) => `${k}_id`)], "all");
  }
}
// Rows `rows` of a math state's tensors, on the device: how finished rows leave the decoder's batch.
const pickGraph = () => new Graph({ meta: {}, opset: 17, graph: {
  nodes: [["ck", 1], ["cv", 1], ["sk", 1], ["sv", 1], ["cmask", 0]].map(([n, axis]) => node("Gather", [n, "rows"], `${n}_out`, { axis })),
  inits: [], inputs: [], outputs: [] } });

async function plainFetch(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
}

export async function createGpuNets(base, { log = () => {}, fetchBytes = plainFetch, budgetMB = 256 } = {}) {
  const adapter = await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw fail("no-webgpu", "this browser gives no WebGPU adapter");
  const { maxStorageBufferBindingSize, maxBufferSize } = adapter.limits;   // the defaults stop at 128 MiB a tensor
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize, maxBufferSize } });
  const largest = Math.min(maxStorageBufferBindingSize, maxBufferSize), mb = (n) => `${Math.round(n / 1048576)} MB`;
  const fits = (bytes) => { if (bytes > largest) throw fail("tensor-too-large", `a tensor of ${mb(bytes)} is over this adapter's limit of ${mb(largest)}`); };
  class CheckedGpu extends Gpu {
    buffer(bytes) { fits(bytes); return super.buffer(bytes); }
    upload(data) { fits(data.byteLength); return super.upload(data); }
  }
  const budget = budgetMB * 1048576, poolLimit = Math.min(POOL_LIMIT, budget / 8);
  const gpu = new CheckedGpu(device, { poolLimit });
  const picker = new GpuGraph(gpu, pickGraph());
  const nets = new Map(), states = new Set();                    // name -> promise of {r, weights}
  let lost = null, tail = Promise.resolve(), weights = 0, lastParts = 1;
  device.lost.then((i) => { lost = `the GPU device was lost: ${i.message || i.reason}`; });

  function load(name) {
    if (!FILES[name]) return Promise.reject(new Error(`no net is called ${name}`));
    if (!nets.has(name)) {
      const p = (async () => {
        const bytes = await fetchBytes(`${String(base).replace(/\/$/, "")}/${FILES[name]}`);
        const t0 = performance.now(), g = Graph.fromBytes(bytes);
        extend(name, g);
        // on the device everything is float32, and Gemm keeps a transposed copy of a weight beside it
        let own = 0;
        const transposed = new Set(g.nodes.filter((n) => n.op === "Gemm" && n.attrs.transB).map((n) => n.inputs[1]));
        for (const [k, t] of g.consts) if (t.dtype !== "i64") own += 4 * count(t.dims) * (transposed.has(k) ? 2 : 1);
        weights += own;
        log(`${name}: ${mb(bytes.length)} file, ${mb(own)} on the device, built in ${Math.round(performance.now() - t0)} ms`);
        return { r: new GpuGraph(gpu, g), g, uploaded: false };
      })();
      nets.set(name, p);
      p.catch(() => nets.delete(name));                          // a failed download may be tried again
    }
    return nets.get(name);
  }
  // A weight stays on the device after its first use, so the copy in JavaScript memory can go.
  function dropCopies({ r, g }) {
    for (const [k, t] of g.consts) if (r.wcache.has(k)) t.data = new Float32Array(0);
  }

  // One executor run. WebGPU reports a failed allocation beside the results, not as an exception, and the results
  // are then wrong, so every run asks.
  async function exec(r, feeds, want, opts) {
    if (lost) throw fail("device-lost", lost);
    device.pushErrorScope("validation");
    device.pushErrorScope("out-of-memory");
    let out, error;
    try { out = await r.run(feeds, want, opts); } catch (e) { error = e; }
    const [oom, invalid] = await Promise.all([device.popErrorScope(), device.popErrorScope()]).catch(() => []);
    if (lost) error = fail("device-lost", lost);
    else if (oom) error = fail("out-of-memory", oom.message || "the GPU is out of memory");
    else if (invalid && !error) error = new Error(invalid.message);
    if (error) {
      for (const t of Object.values(out ?? {})) r.free(t);
      throw error;
    }
    return out;
  }
  async function run(name, feeds, want, opts) {
    const net = await load(name), out = await exec(net.r, feeds, want, opts);
    if (!net.uploaded) { net.uploaded = true; dropCopies(net); }
    return out;
  }

  const held = () => [...states].reduce((a, s) => a + s.parts.reduce((b, p) => b + p.n * (p.T + p.steps) * CACHE, 0), 0);
  // The batch as [first row, rows] parts, each within what the budget leaves.
  function parts(name, B, W, reserve = 0) {
    const free = budget - weights - poolLimit - held() - reserve;
    const most = Math.max(1, Math.floor(free / (W * ROW_COST[name]))), n = Math.ceil(B / most);
    return Array.from({ length: n }, (_, i) => [Math.floor((i * B) / n), Math.floor(((i + 1) * B) / n)]).map(([a, b]) => [a, b - a]);
  }
  // A net over a batch of images, in parts; each part's outputs go to put(out, first row, rows)
  async function batched(name, x, B, H, W, widths, want, put, { w = "w", hold, reserve } = {}) {
    await load(name);                                            // its weights count
    const split = parts(name, B, W, reserve);
    lastParts = split.length;
    for (const [at, n] of split) {
      const px = H * W, feeds = { x: f32(x.subarray(at * px, (at + n) * px), [n, 1, H, W]), [w]: i64(widths.subarray(at, at + n)) };
      put(await run(name, feeds, want, { hold }), at, n);
    }
  }
  async function rows(name, x, B, H, W, widths, key, per, w) {
    const out = new Float32Array(B * per);
    await batched(name, x, B, H, W, widths, [key], (o, at) => out.set(o[key].data, at * per), { w });
    return out;
  }

  const freePart = (p) => { for (const k of ["ck", "cv", "cmask", "sk", "sv"]) picker.free(p[k]); };
  const freeState = (s) => { if (states.delete(s)) s.parts.forEach(freePart); s.parts = []; s.freed = true; };
  // Drop a part's finished rows from its caches once they are half of it. A row is finished when the last step
  // gave it the end token and it is now fed 0.
  async function compact(p, tok) {
    const live = [];
    p.rows.forEach((r, i) => { if (!(p.ids?.[i] === EOS && tok[r] === 0)) live.push(i); });
    if (2 * live.length > p.rows.length) return;
    if (live.length) {
      const names = ["ck", "cv", "sk", "sv", "cmask"].map((k) => `${k}_out`);
      const o = await exec(picker, { ck: p.ck, cv: p.cv, sk: p.sk, sv: p.sv, cmask: p.cmask, rows: i64(live) }, [], { hold: names });
      freePart(p);
      for (const k of ["ck", "cv", "sk", "sv", "cmask"]) p[k] = o[`${k}_out`];
    } else freePart(p);
    p.rows = live.map((i) => p.rows[i]);
    p.ids = live.map((i) => p.ids[i]);
    p.n = live.length;
  }

  const api = {
    async orientPage(x) { return (await run("orientPage", { x: f32(x, [1, 1, 512, 512]) }, ["logits"])).logits.data; },
    orientLine: (x, B, W, widths) => rows("orientLine", x, B, 32, W, widths, "logits", 1),
    async det(x, H, W, regions) {
      const o = await run("det", { x: f32(x, [1, 1, H, W]) }, ["seg", "dist", ...(regions ? ["reg4"] : [])]);
      const [, , h, w] = o.seg.dims;
      return { h, w, seg: o.seg.data, dist: o.dist.data, reg: regions ? o.reg4.data : null };
    },
    routeEnc: (x, B, W, widths) => rows("routeEnc", x, B, 32, W, widths, "emb", 128, "widths"),
    async routePage(emb, geo, N) {
      const { all } = await run("routePage", { emb: f32(emb, [N, 128]), geo: f32(geo, [N, 8]) }, ["all"]);
      const [script, ink, math, hw] = cut(all, [5 * N, N, N, 1]);
      return { script, ink, math, hwPage: hw[0] };
    },
    async rec(group, x, B, W, widths) {
      const withEmb = group === "base", len = new Int32Array(B), ink = new Float32Array(2 * B), emb = withEmb ? new Float32Array(192 * B) : null;
      let T, ids, peak;
      await batched(`rec:${group}`, x, B, 64, W, widths, ["all", "ln"], ({ all, ln }, at, n) => {
        T = (all.data.length / n - 2 - (withEmb ? 192 : 0)) / 2;
        ids ??= new Int32Array(B * T); peak ??= new Float32Array(B * T);
        const [i, p, k, e] = cut(all, [n * T, n * T, 2 * n, ...(withEmb ? [192 * n] : [])]);
        ids.set(i, at * T); peak.set(p, at * T); ink.set(k, at * 2); len.set(ln.data, at);
        if (withEmb) emb.set(e, at * 192);
      });
      return { T, ids, peak, len, ink, emb };
    },
    async mathEnc(x, B, W, widths) {
      await load("mathStep");
      const s = { B, parts: [], freed: false }, hold = ["ck", "cv", "cmask"];
      states.add(s);
      try {
        // the finished parts' caches stay while the later parts run
        await batched("mathEnc", x, B, 96, W, widths, [], (o, at, n) => {
          const none = () => f32(new Float32Array(0), [LAYERS, n, HEADS, 0, D]);
          s.parts.push({ n, T: o.ck.dims[3], steps: 0, ...o, sk: none(), sv: none(), rows: Array.from({ length: n }, (_, i) => at + i), ids: null });
        }, { hold, reserve: B * Math.ceil(W / 8) * CACHE });
      } catch (e) { freeState(s); throw e; }
      return s;
    },
    async mathStep(s, tok, step, banId) {
      if (s.freed) throw new Error("mathStep on a freed MathState");
      const ids = new Int32Array(s.B), prob = new Float32Array(s.B), ban = new Float32Array(VOCAB);
      if (banId >= 0) ban[banId] = -1e9;
      for (const p of s.parts) {
        await compact(p, tok);
        if (!p.n) continue;                                      // its rows have all ended: id 0, prob 0
        const { all, nsk, nsv } = await run("mathStep", { tok: i64(p.rows.map((r) => tok[r])), pos_t: i64([step]), ban: f32(ban, [VOCAB]),
          sk: p.sk, sv: p.sv, ck: p.ck, cv: p.cv, cmask: p.cmask }, ["all"], { hold: ["nsk", "nsv"] });
        picker.free(p.sk); picker.free(p.sv);
        Object.assign(p, { sk: nsk, sv: nsv, steps: p.steps + 1 });
        const [i, q] = cut(all, [p.n, p.n]);
        p.ids = Array.from(i);
        p.rows.forEach((r, j) => { ids[r] = i[j]; prob[r] = q[j]; });
      }
      s.parts = s.parts.filter((p) => p.n);
      return { ids, prob };
    },
    async rel2(f, ge, emb, has, n) {
      const { all } = await run("rel2", { f: f32(f, [1, n, 34]), ge: f32(ge, [1, n, 192]), rec_emb: f32(emb, [1, n, 192]), has_emb: f32(has, [1, n]) }, ["all"]);
      const out = cut(all, [n * (n + 1), n, n * n, n * n, n * n, n * n, n * n, n, n, n]);
      return Object.fromEntries([...REL, ...REL_IDS].map((k, i) => [k, i < REL.length ? out[i] : Int32Array.from(out[i])]));
    },
    async linenet(x, H, W) { return (await run("linenet", { x: f32(x, [1, 1, H, W]) }, ["core"])).core.data; },
  };
  // The executor is not re-entrant: calls wait for each other.
  for (const [k, f] of Object.entries(api)) api[k] = (...a) => { const p = tail.then(() => f(...a)); tail = p.catch(() => {}); return p; };
  return Object.assign(api, {
    mathFree: freeState,
    async ensure(name) { await load(name); },
    memory: () => ({ weights, states: held(), pool: gpu.poolBytes, budget, parts: lastParts }),
    destroy() { device.destroy(); },
    executors: { picker, nets },                                 // for run/check_nets.mjs
  });
}
