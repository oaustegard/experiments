// The net interface of web/nets.d.ts on onnxruntime-node, with the arithmetic Python uses around the nets.
//   const nets = createOrtNets(dir)       dir holds the .onnx files; { threads: 4 } as in Python
// With int8 files onnxruntime by default also quantizes the inputs of every MatMul to int8 (its MatMulNBits kernel at
// accuracy level 4), which no backend here does: on one rel2 call that moved a logit by 0.38. This file turns
// it off, and then int8 results equal the plain float32 arithmetic on the unpacked weights, as on the GPU. Pass
// { quantizeActivations: true } to get what Python's default session gives. fp32 files are the same either way.
// onnxruntime-node comes from a node_modules on the way up, or from a webgpu-kit checkout after `npm ci`
// ($WEBGPU_KIT, by default the folder next to this repo).
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { FILES } from "../web/nets-gpu.js";

const kit = process.env.WEBGPU_KIT ?? resolve(fileURLToPath(import.meta.url), "../../../../webgpu-kit");
export function nodeModule(name) {
  try { return createRequire(import.meta.url)(name); } catch (e) { if (e.code !== "MODULE_NOT_FOUND") throw e; }
  const at = join(kit, "node_modules", name);
  if (!existsSync(at)) throw new Error(`${name} is not installed: run npm ci in a webgpu-kit checkout and set WEBGPU_KIT to it (looked in ${at})`);
  return createRequire(import.meta.url)(at);
}

const D = 24, HEADS = 8, LAYERS = 3;                             // the math decoder's cache: [LAYERS, B, HEADS, P, D]

// argmax and the softmax's value there, per row of V
function peaks(lg, V) {
  const n = lg.length / V, ids = new Int32Array(n), peak = new Float32Array(n);
  for (let r = 0; r < n; r++) {
    const o = r * V;
    let m = 0;
    for (let i = 1; i < V; i++) if (lg[o + i] > lg[o + m]) m = i;
    let s = 0;
    for (let i = 0; i < V; i++) s += Math.exp(lg[o + i] - lg[o + m]);
    ids[r] = m; peak[r] = 1 / s;
  }
  return { ids, peak };
}

export function createOrtNets(dir, { threads = 4, quantizeActivations = false } = {}) {
  const ort = nodeModule("onnxruntime-node"), sessions = new Map();
  const f32 = (data, dims) => new ort.Tensor("float32", data, dims);
  const i64 = (data, dims = [data.length]) => new ort.Tensor("int64", BigInt64Array.from(data, BigInt), dims);
  const load = (name) => {
    if (!FILES[name]) throw new Error(`no net is called ${name}`);
    if (!sessions.has(name)) sessions.set(name, ort.InferenceSession.create(join(dir, FILES[name]), { intraOpNumThreads: threads, interOpNumThreads: 1,
      ...(quantizeActivations ? {} : { extra: { session: { qdq_matmulnbits_accuracy_level: "1" } } }) }));
    return sessions.get(name);
  };
  const run = async (name, feeds) => (await load(name)).run(feeds);
  const batch = (H) => async (name, x, B, W, widths, w = "w") => run(name, { x: f32(x, [B, 1, H, W]), [w]: i64(widths) });
  const at32 = batch(32), at64 = batch(64), at96 = batch(96);
  return {
    async orientPage(x) { return (await run("orientPage", { x: f32(x, [1, 1, 512, 512]) })).logits.data; },
    async orientLine(x, B, W, widths) { return (await at32("orientLine", x, B, W, widths)).logits.data; },
    async det(x, H, W, regions) {
      const { seg, dist, reg } = await run("det", { x: f32(x, [1, 1, H, W]) });
      const [, , h, w] = seg.dims, n = h * w;
      let picked = null;
      if (regions) {
        picked = new Float32Array(4 * n);
        [2, 3, 6, 7].forEach((c, i) => picked.set(reg.data.subarray(c * n, (c + 1) * n), i * n));
      }
      return { h, w, seg: seg.data, dist: dist.data, reg: picked };
    },
    async routeEnc(x, B, W, widths) { return (await at32("routeEnc", x, B, W, widths, "widths")).emb.data; },
    async routePage(emb, geo, N) {
      const o = await run("routePage", { emb: f32(emb, [N, 128]), geo: f32(geo, [N, 8]) });
      return { script: o.script.data, ink: o.ink.data, math: o.math.data, hwPage: o.hw_page.data[0] };
    },
    async rec(group, x, B, W, widths) {
      const { lg, ln, ink, emb } = await at64("rec:" + group, x, B, W, widths);
      return { T: lg.dims[1], ...peaks(lg.data, lg.dims[2]), len: Int32Array.from(ln.data, Number), ink: ink.data, emb: group === "base" ? emb.data : null };
    },
    async mathEnc(x, B, W, widths) {
      const { ck, cv, cmask } = await at96("mathEnc", x, B, W, widths);
      const none = () => f32(new Float32Array(0), [LAYERS, B, HEADS, 0, D]);
      return { B, feeds: { ck, cv, cmask, sk: none(), sv: none() } };
    },
    async mathStep(s, tok, step, banId) {
      if (!s.feeds) throw new Error("mathStep on a freed MathState");
      const { logits, nsk, nsv } = await run("mathStep", { tok: i64(tok), pos_t: i64([step]), ...s.feeds });
      Object.assign(s.feeds, { sk: nsk, sv: nsv });
      const V = logits.dims[1];
      if (banId >= 0) for (let r = 0; r < s.B; r++) logits.data[r * V + banId] = -1e9;
      const { ids, peak } = peaks(logits.data, V);
      return { ids, prob: peak };
    },
    mathFree(s) { s.feeds = null; },
    async rel2(f, ge, emb, has, n) {
      const o = await run("rel2", { f: f32(f, [1, n, 34]), ge: f32(ge, [1, n, 192]), rec_emb: f32(emb, [1, n, 192]), has_emb: f32(has, [1, n]) });
      const out = Object.fromEntries(["succ", "start", "same", "cell", "row", "col", "before"].map((k) => [k, o[k].data]));
      for (const k of ["cls", "cspan", "rspan"]) out[k] = peaks(o[k].data, o[k].dims.at(-1)).ids;
      return out;
    },
    async linenet(x, H, W) { return (await run("linenet", { x: f32(x, [1, 1, H, W]) })).core.data; },
    async ensure(name) { await load(name); },
  };
}
