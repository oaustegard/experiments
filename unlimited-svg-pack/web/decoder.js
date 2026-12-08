// The language model of Unlimited-SVG on hand-written WebGPU kernels (decoder-kernels.js): a DeepSeek-V2-style
// decoder, 12 layers of width 1280 with 10 attention heads of 128, a dense SwiGLU MLP in layer 0 and, in layers
// 1-11, a mixture of 64 experts of which each token uses 6 (plus a shared expert every token uses).
//
//   const dec = await Decoder.create(device, pack, { maxCtx: 16384 });        // pack: web/pack.js
//   const out = await dec.generate(promptIds, imageStart, rows, { maxTokens, temperature, topK, seed, onTokens, signal });
//   // out = { ids: Int32Array, prefillMs, decodeMs, tokPerS, stopped: "eos" | "max" | "abort" }
//
// promptIds is the whole prompt, with the image positions holding any id; rows is the vision encoder's GPUBuffer
// (f32 [n, 1280], web/vision.js) or a Float32Array, and replaces positions imageStart .. imageStart + n - 1.
//
// How a token is computed. Weights stay packed (4-bit codes with one fp16 scale per 32, or int8, or bf16) and the
// kernels read them as they are. Prefill runs the prompt through tiled matmuls and causal flash attention; its
// MoE layers route every token on the GPU, group the (token, expert) pairs by expert there, and run one tiled
// matmul per group of 64 rows. Decoding one token is a fixed chain of 73 dispatches with nothing read back: per
// layer the fused q|k|v matvec (which first RMS-norms its input in workgroup memory, then applies RoPE and writes
// the fp16 KV cache), attention over the cache in chunks of 256 keys, the output projection (which first combines
// the chunks' partial sums), and then for a MoE layer three dispatches: norm + router matvec + softmax + top-6
// selection; the gate|up matvec over the 6 selected experts' rows of the expert stack and the shared expert, with
// SwiGLU; the down matvecs with the routing-weighted sum into the residual. The output head norms its own input; the last
// dispatch picks the next token (argmax, or temperature / top-k sampling with a seeded hash) and writes its
// embedding for the next step. Token ids are read back a batch of steps at a time.
//
// Model facts this file relies on (checked against the manifest's config in configOf): RoPE is LlamaAttention's
// (rotate-half, theta 10000, positions 0, 1, ...; the checkpoint has use_mla false, so the MLA attention class
// with its interleaved RoPE in modeling_deepseekv2.py is never built), the router is softmax over all experts with
// the top-k probabilities used unnormalized (norm_topk_prob false, routed_scaling_factor 1), all in float32.

import * as KN from "./decoder-kernels.js";

const U = () => GPUBufferUsage;
const grid2 = (g) => (g <= 65535 ? [g, 1] : [65535, Math.ceil(g / 65535)]);
const up = (n, m) => Math.ceil(n / m) * m;
const fkey = (w) => w.fmt + (w.fmt === "q4" && w.G !== 32 ? "g" + w.G : "");

// The decoder's shape from a pack manifest.
export function configOf(manifest) {
  const d = manifest.config.decoder;
  if (d.rope_scaling) throw new Error("Decoder: rope_scaling is not supported");
  if ((d.scoring ?? "softmax") !== "softmax" || d.norm_topk_prob || (d.routed_scaling ?? 1) !== 1) throw new Error("Decoder: expected a softmax router with unnormalized top-k weights");
  if ((d.act ?? "silu") !== "silu") throw new Error("Decoder: expected SiLU");
  const c = { H: d.hidden, heads: d.heads, hd: d.head_dim, layers: d.layers, dense: d.dense_layers, I0: d.dense_ffn,
    E: d.experts, topk: d.top_k, I: d.expert_ffn, IS: d.shared_ffn, V: manifest.config.vocab, eps: d.rms_eps,
    theta: d.rope_theta, maxPos: d.max_pos, eos: manifest.eos ?? manifest.config.eos, bos: manifest.bos ?? manifest.config.bos };
  if (c.heads * c.hd !== c.H) throw new Error("Decoder: heads * head_dim must equal the hidden size");
  if (c.H % 32 || c.hd % 32 || 256 % c.hd || c.I % 32 || c.IS % 32 || c.I0 % 32) throw new Error("Decoder: widths must be multiples of 32 and the head dim 32, 64, 128 or 256");
  if (c.E > 256 || c.topk > c.E) throw new Error("Decoder: at most 256 experts");
  return c;
}

// A repeating cycle of period p <= 80 tokens over the last max(400, 12 p) tokens: the greedy loops some photos
// and posters fall into. Used by generate's stopOnLoop.
export function loops(ids) {
  const n = ids.length;
  if (n < 400) return false;
  for (let p = 1; p <= 80; p++) {
    const span = Math.max(400, 12 * p);
    if (n < span + p) continue;
    let ok = true;
    for (let i = n - span; i < n; i++) if (ids[i] !== ids[i - p]) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}

export class Decoder {
  // opts.maxCtx: the longest prompt + output in tokens (default 16,384; the model's limit is 32,768). The KV cache
  // starts smaller and grows to it. opts.onProgress(fraction, label) while weights upload.
  static async create(device, pack, opts = {}) {
    const d = new Decoder(device, configOf(pack.manifest), opts);
    await d._load(pack, opts.onProgress);
    await d._init();
    return d;
  }

  constructor(device, cfg, opts = {}) {
    this.dev = device; this.cfg = cfg; this.opts = opts;
    this.maxCtx = Math.min(opts.maxCtx ?? 16384, cfg.maxPos ?? Infinity);
    this.pipes = {}; this.owned = [];
    this.kv = null; this.kvCap = 0;
    this.kv32 = !!opts.kvF32;                   // opts.kvF32: keep the KV cache in f32 (twice the memory and attention bytes)
    this.kvw = cfg.heads * cfg.hd / (this.kv32 ? 1 : 2);   // u32 words per position
    this.busy = false;
  }

  // ---- buffers ----
  _buf(bytes, label, own = this.owned) {
    const b = this.dev.createBuffer({ label, size: Math.max(16, up(bytes, 4)), usage: U().STORAGE | U().COPY_SRC | U().COPY_DST });
    if (own) own.push(b);
    return b;
  }
  _data(view, label, own = this.owned) {
    const u8 = view instanceof Uint8Array ? view : new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    const b = this.dev.createBuffer({ label, size: Math.max(16, up(u8.byteLength, 4)), usage: U().STORAGE | U().COPY_SRC | U().COPY_DST, mappedAtCreation: true });
    new Uint8Array(b.getMappedRange()).set(u8);
    b.unmap();
    if (own) own.push(b);
    return b;
  }
  async read(buf, count, offset = 0, type = Float32Array) {
    const rb = this.dev.createBuffer({ size: count * 4, usage: U().MAP_READ | U().COPY_DST });
    const enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(buf, offset * 4, rb, 0, count * 4);
    this.dev.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new type(rb.getMappedRange().slice(0));
    rb.unmap(); rb.destroy();
    return out;
  }

  // ---- weights ----
  async _load(pack, onProgress) {
    const c = this.cfg, L = "model.layers.";
    const jobs = [];   // [descriptor, label, setter], in file order
    let total = 0;
    const leaf = (desc, label, set) => { jobs.push([desc, label, set]); total += desc.length; };
    const mat = (name, N, K) => {
      const r = pack.record(name);
      if (!KN.STYPE[r.fmt]) throw new Error(`${name}: weight format ${r.fmt}`);
      if (r.N !== N || r.K !== K) throw new Error(`${name}: [${r.N}, ${r.K}], expected [${N}, ${K}]`);
      if (r.b) throw new Error(`${name}: decoder matrices have no bias`);
      const m = { name, fmt: r.fmt, N, K, G: r.G || 32, W: null, S: null };
      leaf(r.w, name + ".w", (b) => { m.W = b; });
      if (r.s) leaf(r.s, name + ".s", (b) => { m.S = b; });
      return m;
    };
    const vec = (name, n) => {
      const r = pack.record(name);
      if (r.dtype !== "float32" || r.length !== n * 4) throw new Error(`${name}: expected ${n} float32 values`);
      const v = { buf: null };
      leaf(r, name, (b) => { v.buf = b; });
      return v;
    };
    const w = this.w = { table: mat("model.embed_tokens", c.V, c.H), layers: [] };
    for (let i = 0; i < c.layers; i++) {
      const p = L + i + ".", Ly = { moe: i >= c.dense };
      Ly.ln1 = vec(p + "input_layernorm.weight", c.H);
      Ly.qkv = mat(p + "self_attn.qkv_proj", 3 * c.H, c.H);
      Ly.o = mat(p + "self_attn.o_proj", c.H, c.H);
      Ly.ln2 = vec(p + "post_attention_layernorm.weight", c.H);
      if (!Ly.moe) {
        Ly.gu = mat(p + "mlp.gate_up_proj", 2 * c.I0, c.H);
        Ly.down = mat(p + "mlp.down_proj", c.H, c.I0);
      } else {
        Ly.router = vec(p + "mlp.gate.weight", c.E * c.H);
        Ly.sgu = mat(p + "mlp.shared_experts.gate_up_proj", 2 * c.IS, c.H);
        Ly.sdown = mat(p + "mlp.shared_experts.down_proj", c.H, c.IS);
        Ly.xgu = mat(p + "mlp.experts.gate_up_proj", c.E * 2 * c.I, c.H);       // expert e: rows e * 2I (gate) and e * 2I + I (up)
        Ly.xdown = mat(p + "mlp.experts.down_proj", c.E * c.H, c.I);            // expert e: rows e * H
      }
      w.layers.push(Ly);
    }
    w.norm = vec("model.norm.weight", c.H);
    w.head = mat("lm_head", c.V, c.H);
    const lim = this.dev.limits.maxStorageBufferBindingSize;
    for (const [d, label] of jobs) if (d.length > lim) throw new Error(`${label} is ${d.length} bytes, over this device's ${lim}-byte storage binding limit (request a larger maxStorageBufferBindingSize)`);
    jobs.sort((a, b) => (a[0].offset ?? 0) - (b[0].offset ?? 0));
    this.weightBytes = total;
    let done = 0, ahead = null;
    for (let i = 0; i < jobs.length; i++) {
      const cur = ahead ?? pack.bytes(jobs[i][0]);
      ahead = i + 1 < jobs.length ? pack.bytes(jobs[i + 1][0]) : null;   // the next shard inflates while this one uploads
      if (ahead) ahead.catch(() => {});
      const u8 = await cur;
      jobs[i][2](this._data(u8, jobs[i][1]));
      done += jobs[i][0].length;
      if (onProgress) onProgress(done / total, jobs[i][1]);
    }
  }

  // ---- pipelines and steps ----
  // In collect mode (create time) recording only gathers the shaders to compile; afterwards it makes bind groups.
  _step(list, name, make, params, bufs, x, y = 1) {
    if (this._collect) { this._collect.set(name, make); return null; }
    let pipe = this.pipes[name];
    if (!pipe) {
      const module = this.dev.createShaderModule({ code: make(), label: name });
      pipe = this.pipes[name] = this.dev.createComputePipeline({ layout: "auto", compute: { module, entryPoint: "main" }, label: name });
    }
    const u = new ArrayBuffer(64), u32 = new Uint32Array(u), f32 = new Float32Array(u);
    u32.set(params.a || [], 0); u32.set(params.b || [], 4); u32.set(params.c || [], 8); f32.set(params.f || [], 12);
    const ub = this.dev.createBuffer({ size: 64, usage: U().UNIFORM, mappedAtCreation: true });
    new Uint8Array(ub.getMappedRange()).set(new Uint8Array(u));
    ub.unmap();
    (list.uniforms || (list.uniforms = [])).push(ub);
    const entries = [{ binding: 0, resource: { buffer: ub } }, ...bufs.map((b, i) => ({ binding: i + 1, resource: { buffer: b } }))];
    const st = { name, pipe, group: this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries, label: name }), x, y };
    list.push(st);
    return st;
  }
  _free(list) { for (const u of list.uniforms || []) u.destroy(); list.length = 0; list.uniforms = []; }
  _encode(list, enc) {
    const pass = enc.beginComputePass();
    for (const s of list) { pass.setPipeline(s.pipe); pass.setBindGroup(0, s.group); pass.dispatchWorkgroups(s.x, s.y); }
    pass.end();
  }
  async _submit(list, wait = true) {
    if (!list.length) return;
    const enc = this.dev.createCommandEncoder();
    this._encode(list, enc);
    this.dev.queue.submit([enc.finish()]);
    this._free(list);
    if (wait) await this.dev.queue.onSubmittedWorkDone();
  }

  async _init() {
    const c = this.cfg, dev = this.dev;
    this.zero = this._buf(16, "zero");
    for (const m of [this.w.table, this.w.head, ...this.w.layers.flatMap((L) => [L.qkv, L.o, L.gu, L.down, L.sgu, L.sdown, L.xgu, L.xdown])]) if (m && !m.S) m.S = this.zero;
    this.maxChunks = Math.ceil(this.maxCtx / 256);
    const b = this.b = {
      cs: this._buf((this.maxCtx * c.hd + c.layers * c.H) * 4, "rope+gains"),   // RoPE rows, then every layer's first-norm gains
      st: this._buf(32, "state"), out: this._buf(this.maxCtx * 4, "out"), logits: this._buf(c.V * 4, "logits"),
      x: this._buf(c.H * 4, "x"), xn: this._buf(c.H * 4, "xn"), q: this._buf(c.H * 4, "q"), att: this._buf(c.H * 4, "att"),
      hid: this._buf(Math.max(c.I0, c.topk * c.I + c.IS) * 4, "hid"), sel: this._buf(2 * c.topk * 4, "sel"),
      pml: this._buf(c.heads * this.maxChunks * 8, "pml"), pa: this._buf(c.heads * this.maxChunks * c.hd * 4, "pa"),
    };
    this.gainOff = this.maxCtx * c.hd;
    dev.queue.writeBuffer(b.cs, 0, KN.ropeRows(this.maxCtx, KN.invFreq(c.theta, c.hd)));
    {
      const enc = dev.createCommandEncoder();
      this.w.layers.forEach((Ly, i) => enc.copyBufferToBuffer(Ly.ln1.buf, 0, b.cs, (this.gainOff + i * c.H) * 4, c.H * 4));
      dev.queue.submit([enc.finish()]);
    }
    // every shader both passes use, compiled together
    this._collect = new Map();
    const nil = this.w.layers.map(() => ({ K: null, V: null }));
    this._recordDecode([], nil, { k: 1, seed: 0, invT: 1, ngram: 20 });
    this._recordPrefill([], nil, {}, 0, 1, true);
    const shaders = this._collect;
    this._collect = null;
    await Promise.all([...shaders].map(async ([name, make]) => {
      const module = dev.createShaderModule({ code: make(), label: name });
      const info = await module.getCompilationInfo();
      const errs = info.messages.filter((m) => m.type === "error");
      if (errs.length) throw new Error(`${name} WGSL: ` + errs.map((m) => `${m.lineNum}:${m.linePos} ${m.message}`).join("; "));
      this.pipes[name] = await dev.createComputePipelineAsync({ layout: "auto", compute: { module, entryPoint: "main" }, label: name });
    }));
    this.shaderCount = shaders.size;
  }

  // ---- recording helpers ----
  // norm: { buf } of gains: X is rms-normed inside the kernel. attn: true: the input is the attention output,
  // combined inside the kernel from b.pml / b.pa (X is ignored).
  _mv(list, w, X, Y, { glu = false, acc = false, norm = null, attn = false } = {}) {
    const N = glu ? w.N / 2 : w.N, c = this.cfg, b = this.b;
    const pre = norm ? "norm" : attn ? "attn" : null;
    this._step(list, `mv_${fkey(w)}_${+glu}${+acc}${pre ? "_" + pre + w.K : ""}`, () => KN.mvWGSL(w.fmt, { glu, acc, G: w.G, pre, K: w.K, HD: c.hd }),
      { a: [N, w.K / 32, 0, 0], b: [this.maxChunks], f: [c.eps] },
      pre === "norm" ? [w.W, w.S, X, Y, norm.buf] : pre === "attn" ? [w.W, w.S, b.st, Y, b.pml, b.pa] : [w.W, w.S, X, Y], ...grid2(Math.ceil(N / 32)));
  }
  _mm(list, w, X, Y, T, { glu = false, acc = false, group = null } = {}) {
    const name = `mm_${fkey(w)}_${+glu}${+!!group}${+acc}`, make = () => KN.mmWGSL(w.fmt, { glu, grouped: !!group, acc, G: w.G });
    if (group) {
      this._step(list, name, make, { a: [0, w.K, group.N, 0], b: [0, 0, group.rpe, group.xdiv], c: [group.cap] },
        [w.W, w.S, X, Y, group.list, group.tiles], Math.ceil(group.N / (glu ? 32 : 64)), group.maxTiles);
    } else {
      const N = glu ? w.N / 2 : w.N;
      this._step(list, name, make, { a: [T, w.K, N, 0], b: [0, 0, 0, 1] }, [w.W, w.S, X, Y], Math.ceil(N / (glu ? 32 : 64)), Math.ceil(T / 64));
    }
  }
  _norm(list, g, X, Y, rows, xrow = 0) {
    this._step(list, "norm", () => KN.NORM, { a: [this.cfg.H, rows], b: [xrow, 0], f: [this.cfg.eps] }, [g.buf, X, Y], ...grid2(rows));
  }
  // The last three dispatches of every pass: final norm (row xrow of X), output head, next token.
  // fused (decode, xrow 0): the norm runs inside the head's kernel.
  _tail(list, X, xrow, sm, fused = false) {
    const c = this.cfg, b = this.b, t = this.w.table;
    if (fused) this._mv(list, this.w.head, X, b.logits, { norm: this.w.norm });
    else {
      this._norm(list, this.w.norm, X, b.xn, 1, xrow);
      this._mv(list, this.w.head, b.xn, b.logits);
    }
    if (sm.ngram > 1) this._step(list, "ngramban", () => KN.ngramBanWGSL(), { a: [sm.ngram, this.maxCtx] }, [b.st, b.out, b.logits],
      Math.ceil(this.maxCtx / 256));
    this._step(list, `sample_${fkey(t)}`, () => KN.sampleWGSL(t.fmt, t.G), { a: [c.V, sm.k, sm.seed, this.maxCtx], b: [c.H], f: [sm.invT] },
      [b.logits, b.st, b.out, t.W, t.S, b.x], 1);
  }

  // One decode step: the token whose embedding is in b.x, at cache position ST[0].
  _recordDecode(list, kv, sm) {
    const c = this.cfg, b = this.b, scale = c.hd ** -0.5;
    list.attn = [];
    this.w.layers.forEach((Ly, li) => {
      this._step(list, `mvqkv_${fkey(Ly.qkv)}_${c.hd}_n${c.H}_${+this.kv32}`, () => KN.mvqkvWGSL(Ly.qkv.fmt, c.hd, Ly.qkv.G, c.H, this.kv32),
        { a: [c.heads, c.H / 32, this.kvw], b: [this.gainOff + li * c.H], f: [c.eps] },
        [Ly.qkv.W, Ly.qkv.S, b.x, b.q, kv[li].K, kv[li].V, b.cs, b.st], 3 * c.heads * (c.hd / 32));
      list.attn.push(this._step(list, `dattn1_${c.hd}_${+this.kv32}`, () => KN.dattn1WGSL(c.hd, this.kv32), { a: [c.heads, 0, this.kvw, this.maxChunks], f: [scale] },
        [b.st, b.q, kv[li].K, kv[li].V, b.pml, b.pa], 1, c.heads));
      const ab = this._abl, aslot = ab ? ab.layers.indexOf(li) : -1;
      if (aslot >= 0 && ab.attn) this._step(list, "ablate", () => KN.ablateWGSL(), { a: [c.H, aslot, 0], f: [ab.alpha] }, [ab.dirs, b.x, ab.save], 1);
      this._mv(list, Ly.o, null, b.x, { acc: true, attn: true });
      if (aslot >= 0 && ab.attn) this._step(list, "ablate", () => KN.ablateWGSL(), { a: [c.H, aslot, 1], f: [ab.alpha] }, [ab.dirs, b.x, ab.save], 1);
      if (!Ly.moe) {
        this._mv(list, Ly.gu, b.x, b.hid, { glu: true, norm: Ly.ln2 });
        this._mv(list, Ly.down, b.hid, b.x, { acc: true });
      } else {
        const fe = fkey(Ly.xgu), fs = fkey(Ly.sgu), fde = fkey(Ly.xdown), fds = fkey(Ly.sdown);
        this._step(list, "route_fused", () => KN.routeWGSL({ H: c.H, E: c.E, topk: c.topk, fused: true }), { f: [c.eps] },
          [Ly.ln2.buf, Ly.router.buf, b.x, b.xn, b.sel], 1);
        this._step(list, `moegu_${fe}_${fs}`, () => KN.moeguWGSL(Ly.xgu.fmt, Ly.sgu.fmt, { Ge: Ly.xgu.G, Gs: Ly.sgu.G }), { a: [c.I, c.IS, c.H / 32, c.topk] },
          [b.sel, Ly.xgu.W, Ly.xgu.S, Ly.sgu.W, Ly.sgu.S, b.xn, b.hid], Math.ceil(c.topk * c.I / 32) + Math.ceil(c.IS / 32));
        this._step(list, `moedown_${fde}_${fds}`, () => KN.moedownWGSL(Ly.xdown.fmt, Ly.sdown.fmt, { topk: c.topk, Ge: Ly.xdown.G, Gs: Ly.sdown.G }), { a: [c.H, c.I, c.IS, c.topk] },
          [b.sel, Ly.xdown.W, Ly.xdown.S, Ly.sdown.W, Ly.sdown.S, b.hid, b.x], Math.ceil(c.H / 32));
      }
      if (aslot >= 0 && !ab.attn) this._step(list, "ablate", () => KN.ablateWGSL(), { a: [c.H, aslot, 2], f: [ab.alpha] }, [ab.dirs, b.x, ab.save], 1);
      const cap = this._cap, slot = cap ? cap.layers.indexOf(li) : -1;
      if (slot >= 0) this._step(list, "capture", () => KN.captureWGSL(), { a: [c.H, cap.every, slot, cap.rows] }, [b.st, b.x, cap.buf], 1);
    });
    this._tail(list, b.x, 0, sm, true);
    return list;
  }

  // Scratch for prefill chunks of up to C tokens.
  _prefillBufs(C, own) {
    const c = this.cfg, f = 4, B = (n, label) => this._buf(n, label, own);
    const maxTiles = this._maxTiles(C);
    return { C, x: B(C * c.H * f, "px"), xn: B(C * c.H * f, "pxn"), qkv: B(C * 3 * c.H * f, "pqkv"), att: B(C * c.H * f, "patt"),
      hh: B(C * Math.max(c.I0, c.IS) * f, "phh"), sel: B(C * 2 * c.topk * 4, "psel"), prob: B(C * c.E * f, "pprob"),
      list: B(c.E * C * 4, "plist"), tiles: B((1 + maxTiles) * 16, "ptiles"), hid: B(C * c.topk * c.I * f, "phid"), od: B(C * c.topk * c.H * f, "pod") };
  }
  // Upper bound on the tiles of 64 rows that T tokens' (token, expert) pairs need when grouped by expert.
  _maxTiles(T) { const c = this.cfg; return Math.min(c.E * Math.ceil(T / 64), Math.floor(c.topk * T / 64) + c.E); }

  // T prompt tokens at positions c0 .. c0 + T - 1. With `last`, the final norm, head and first token follow.
  // hook(name, li) is called where a parity check may want to read p.x or p.prob ("embeds", "router", "layer").
  _recordPrefill(list, kv, p, c0, T, last, sm = { k: 1, seed: 0, invT: 1 }, hook = null, src = {}) {
    const c = this.cfg, t = this.w.table, scale = c.hd ** -0.5;
    const cut = hook ? (name, li) => { (list.cuts || (list.cuts = [])).push({ at: list.length, name, li }); } : () => {};
    this._step(list, `embed_${fkey(t)}`, () => KN.embedWGSL(t.fmt, t.G), { a: [T, c.H, c0] }, [src.map, src.img, t.W, t.S, p.x], ...grid2(Math.ceil(T * c.H / 256)));
    cut("embeds", -1);
    this.w.layers.forEach((Ly, li) => {
      this._norm(list, Ly.ln1, p.x, p.xn, T);
      this._mm(list, Ly.qkv, p.xn, p.qkv, T);
      this._step(list, `ropekv_${c.hd}_${+this.kv32}`, () => KN.ropekvWGSL(c.hd, this.kv32), { a: [T, c.heads], b: [c0, this.kvw] }, [p.qkv, kv[li].K, kv[li].V, this.b.cs],
        ...grid2(Math.ceil(T * 3 * c.heads * (c.hd / 4) / 64)));
      this._step(list, `attn_${c.hd}_${+this.kv32}`, () => KN.attnWGSL(c.hd, 8, this.kv32), { a: [T, 3 * c.H, c.heads, this.kvw], b: [c0], f: [scale] }, [p.qkv, kv[li].K, kv[li].V, p.att],
        Math.ceil(T / 64), c.heads);
      this._mm(list, Ly.o, p.att, p.x, T, { acc: true });
      this._norm(list, Ly.ln2, p.x, p.xn, T);
      if (!Ly.moe) {
        this._mm(list, Ly.gu, p.xn, p.hh, T, { glu: true });
        this._mm(list, Ly.down, p.hh, p.x, T, { acc: true });
      } else {
        const g = { list: p.list, tiles: p.tiles, cap: p.C, maxTiles: this._maxTiles(T) };
        this._step(list, "route", () => KN.routeWGSL({ H: c.H, E: c.E, topk: c.topk, fused: false }), { a: [T] }, [Ly.router.buf, p.xn, p.sel, p.prob], ...grid2(T));
        cut("router", li);
        this._step(list, "plan", () => KN.planWGSL({ E: c.E, topk: c.topk }), { a: [T, p.C] }, [p.sel, p.list, p.tiles], 1);
        this._mm(list, Ly.xgu, p.xn, p.hid, T, { glu: true, group: { ...g, N: c.I, rpe: 2 * c.I, xdiv: c.topk } });
        this._mm(list, Ly.xdown, p.hid, p.od, T, { group: { ...g, N: c.H, rpe: c.H, xdiv: 1 } });
        this._step(list, "combine", () => KN.combineWGSL(c.topk), { a: [T, c.H] }, [p.sel, p.od, p.x], ...grid2(Math.ceil(T * c.H / 256)));
        this._mm(list, Ly.sgu, p.xn, p.hh, T, { glu: true });
        this._mm(list, Ly.sdown, p.hh, p.x, T, { acc: true });
      }
      cut("layer", li);
    });
    if (last) this._tail(list, p.x, T - 1, sm);
    return list;
  }

  // ---- KV cache ----
  // Make room for `need` positions, keeping the first `used`. Grows by doubling up to maxCtx.
  _ensureKV(need, used = 0) {
    if (need > this.maxCtx) throw new Error(`Decoder: ${need} positions, over maxCtx ${this.maxCtx}`);
    if (this.kv && need <= this.kvCap) return false;
    const cap = Math.min(this.maxCtx, up(Math.max(need, 2 * this.kvCap), 256)), bytes = cap * this.kvw * 4;
    if (bytes > this.dev.limits.maxStorageBufferBindingSize) throw new Error(`Decoder: a ${cap}-token KV cache needs ${bytes}-byte buffers, over this device's storage binding limit`);
    const old = this.kv;
    this.kv = this.w.layers.map((_, i) => {
      const n = { K: this._buf(bytes, "k" + i, null), V: this._buf(bytes, "v" + i, null) };
      if (old && used) {
        const enc = this.dev.createCommandEncoder();
        enc.copyBufferToBuffer(old[i].K, 0, n.K, 0, used * this.kvw * 4);
        enc.copyBufferToBuffer(old[i].V, 0, n.V, 0, used * this.kvw * 4);
        this.dev.queue.submit([enc.finish()]);
      }
      if (old) { old[i].K.destroy(); old[i].V.destroy(); }
      return n;
    });
    this.kvCap = cap;
    return true;
  }

  // Free the KV cache (the next generate allocates it again).
  releaseCache() {
    if (this.busy) throw new Error("Decoder is generating");
    if (this.kv) for (const l of this.kv) { l.K.destroy(); l.V.destroy(); }
    this.kv = null; this.kvCap = 0;
  }

  // ---- generation ----
  // promptIds: token ids of the whole prompt. imageStart, rows: positions imageStart .. imageStart + n - 1 take
  // the n rows of `rows` (GPUBuffer f32 [n, H] or Float32Array; n from opts.imageRows, else the buffer's size).
  // opts: maxTokens (to the end of the context), temperature (0 = greedy), topK (50, at most 256; used when
  //   temperature > 0), seed (random when omitted), onTokens(newIds, allIds) per readback batch, signal,
  //   batch (16 decode steps per submit; ids are read back once per batch, two batches in flight),
  //   noRepeatNgram (20, as Baidu's infer(): no n-gram of the output appears twice; 0 turns it off),
  //   chunk (1152 prompt tokens per prefill pass), stopOnLoop (false; true stops a repeating cycle with
  //   stopped "loop"), onPrefill(done, total), probe(name, info) for parity checks.
  // Returns { ids (without the end token), prefillMs, decodeMs, tokPerS, stopped, promptTokens, seed }.
  async generate(promptIds, imageStart, rows, opts = {}) {
    if (this.busy) throw new Error("Decoder.generate is already running");
    this.busy = true;
    const tmp = [];
    try { return await this._generate(promptIds, imageStart, rows, opts, tmp); }
    finally { for (const b of tmp) b.destroy(); if (this._cap) { this._cap.buf.destroy(); this._cap = null; } if (this._abl) { this._abl.dirs.destroy(); this._abl.save.destroy(); this._abl = null; } this.busy = false; }
  }

  async _generate(promptIds, imageStart, rows, opts, tmp) {
    const c = this.cfg, dev = this.dev, b = this.b, P = promptIds.length, t0 = performance.now();
    if (!P) throw new Error("Decoder.generate: empty prompt");
    if (P >= this.maxCtx) throw new Error(`Decoder.generate: the prompt has ${P} tokens, maxCtx is ${this.maxCtx}`);
    const maxTokens = Math.max(1, Math.min(opts.maxTokens ?? Infinity, this.maxCtx - P));
    const temperature = opts.temperature ?? 0;
    const seed = (opts.seed ?? Math.floor(Math.random() * 4294967296)) >>> 0;
    const sm = temperature > 0 ? { k: Math.max(1, Math.min(opts.topK || 50, KN.MAXK, c.V)), seed, invT: 1 / temperature } : { k: 1, seed, invT: 1 };
    sm.ngram = Math.max(0, Math.floor(opts.noRepeatNgram ?? 20));
    // opts.capture = { layers: [li, ...], every }: residual stream after those layers, every `every` decode steps
    this._cap = null;
    if (opts.capture && opts.capture.layers && opts.capture.layers.length) {
      const every = Math.max(1, opts.capture.every | 0 || 16), rows = Math.floor(maxTokens / every) + 1, layers = opts.capture.layers.slice();
      this._cap = { layers, every, rows, buf: this._buf(layers.length * rows * c.H * 4, "capture", null) };   // freed after the readback
    }
    // opts.ablate = { layers: [li, ...], dirs: Float32Array [layers.length * H] of unit vectors, alpha (1), where ("attn" | "resid") }:
    // at every decode step (prefill is left alone), remove alpha times the component along that layer's direction from
    // the attention output of the layer ("attn", what an o_proj edit would do) or from the residual after it ("resid").
    this._abl = null;
    if (opts.ablate && opts.ablate.layers && opts.ablate.layers.length) {
      const a = opts.ablate, dirs = a.dirs instanceof Float32Array ? a.dirs : Float32Array.from(a.dirs);
      if (dirs.length !== a.layers.length * c.H) throw new Error(`Decoder.generate: ablate.dirs has ${dirs.length} floats, expected ${a.layers.length} x ${c.H}`);
      if (a.where && a.where !== "attn" && a.where !== "resid") throw new Error(`Decoder.generate: ablate.where is "attn" or "resid", not ${a.where}`);
      this._abl = { layers: a.layers.slice(), alpha: a.alpha ?? 1, attn: (a.where ?? "attn") === "attn", dirs: this._data(dirs, "ablate", null), save: this._buf(c.H * 4, "ablsave", null) };   // freed in generate(), not with the prefill scratch
    }
    const aborted = () => !!(opts.signal && opts.signal.aborted);

    // the prompt: token ids, with the image positions pointing at rows of the image buffer
    const map = Uint32Array.from(promptIds);
    let img = this.zero, nImg = 0;
    if (rows) {
      const isBuf = typeof GPUBuffer !== "undefined" && rows instanceof GPUBuffer;
      nImg = opts.imageRows ?? Math.floor((isBuf ? rows.size / 4 : rows.length) / c.H);
      if (imageStart < 0 || imageStart + nImg > P) throw new Error(`Decoder.generate: image rows ${imageStart} .. ${imageStart + nImg - 1} do not fit a prompt of ${P} tokens`);
      if (isBuf) img = rows; else { img = this._data(rows, "img", tmp); }
      for (let i = 0; i < nImg; i++) map[imageStart + i] = (0x80000000 | i) >>> 0;
    }
    for (let i = 0; i < P; i++) if (!(map[i] & 0x80000000) && map[i] >= c.V) throw new Error(`Decoder.generate: token id ${map[i]} at ${i} is outside the vocabulary`);
    const mapb = this._data(map, "map", tmp);

    this._ensureKV(Math.min(this.maxCtx, P + Math.min(maxTokens, opts.kvAhead ?? 2048)));
    dev.queue.writeBuffer(b.st, 0, new Uint32Array([P - 1, 0, 0, 0, 0, 0, 0, 0]));

    // prefill
    const C = Math.min(up(P, 64), up(opts.chunk ?? 1152, 64));
    const pown = [], p = this._prefillBufs(C, pown);
    tmp.push(...pown);
    const per = opts.layersPerSubmit ?? 2, nl = c.layers;
    for (let c0 = 0; c0 < P; c0 += C) {
      const T = Math.min(C, P - c0), last = c0 + T >= P;
      const list = this._recordPrefill([], this.kv, p, c0, T, last, sm, opts.probe || true, { map: mapb, img });
      // submit in segments: every `per` layers, and at every point a probe may read
      const cuts = list.cuts, uniforms = list.uniforms;
      let at = 0;
      const run = async (to, wait) => {
        if (to > at) {
          const enc = dev.createCommandEncoder();
          this._encode(list.slice(at, to), enc);
          dev.queue.submit([enc.finish()]);
          at = to;
        }
        if (wait) await dev.queue.onSubmittedWorkDone();
      };
      for (const cut of cuts) {
        const info = { c0, T, layer: cut.li };
        if (cut.name === "embeds") {
          if (opts.probe) { await run(cut.at, false); await opts.probe("prompt_embeds", { ...info, cols: c.H, read: () => this.read(p.x, T * c.H) }); }
        } else if (cut.name === "router") {
          if (opts.probe) { await run(cut.at, false); await opts.probe("router" + cut.li, { ...info, cols: c.E, read: () => this.read(p.prob, T * c.E), sel: () => this.read(p.sel, T * 2 * c.topk, 0, Uint32Array) }); }
        } else {
          if (opts.probe) { await run(cut.at, false); await opts.probe("dec_h" + cut.li, { ...info, cols: c.H, read: () => this.read(p.x, T * c.H) }); }
          if ((cut.li + 1) % per === 0 || cut.li === nl - 1) {
            await run(cut.at, true);
            if (opts.onPrefill) opts.onPrefill(c0 + T * (cut.li + 1) / nl, P);
            if (aborted()) { tmp.push(...uniforms); return this._result([], "abort", performance.now() - t0, 0, P, seed); }
          }
        }
      }
      await run(list.length, false);
      tmp.push(...uniforms);
    }
    if (opts.probe) await opts.probe("logits_last", { cols: c.V, read: () => this.read(b.logits, c.V) });
    const first = (await this.read(b.out, 1, 0, Uint32Array))[0];
    for (const x of tmp.splice(0)) x.destroy();   // prefill scratch, uniforms, the prompt map: all done with
    const prefillMs = performance.now() - t0, t1 = performance.now();

    // decode
    const ids = [first];
    let stopped = first === c.eos && !opts.ignoreEos ? "eos" : maxTokens <= 1 ? "max" : null;
    if (opts.onTokens && first !== c.eos) opts.onTokens([first], ids);
    let dec = null;
    const per2 = Math.max(1, opts.batch ?? 16);
    const reads = [0, 1].map(() => { const r = dev.createBuffer({ size: per2 * 4, usage: U().MAP_READ | U().COPY_DST }); tmp.push(r); return r; });
    let pos = P, produced = 1;   // the next step runs token `produced - 1` at position `pos` and writes token `produced`
    const inflight = [];
    const enqueue = (k, slot) => {
      const grew = this._ensureKV(pos + k, pos);
      if (!dec || grew) {
        if (dec) this._free(dec);
        dec = this._recordDecode([], this.kv, sm);
        this.dispatchesPerStep = dec.length;
      }
      const enc = dev.createCommandEncoder();
      const pass = enc.beginComputePass();
      for (let s = 0; s < k; s++) {
        const chunks = Math.floor((pos + s) / 256) + 1;
        for (const a of dec.attn) a.x = chunks;
        for (const d of dec) { pass.setPipeline(d.pipe); pass.setBindGroup(0, d.group); pass.dispatchWorkgroups(d.x, d.y); }
      }
      pass.end();
      enc.copyBufferToBuffer(b.out, produced * 4, reads[slot], 0, k * 4);
      dev.queue.submit([enc.finish()]);
      pos += k; produced += k;
      return { slot, k };
    };
    try {
      while (!stopped) {
        while (inflight.length < 2 && produced < maxTokens) {
          inflight.push(enqueue(Math.min(per2, maxTokens - produced), inflight.length ? 1 - inflight[inflight.length - 1].slot : 0));
        }
        if (!inflight.length) { stopped = "max"; break; }
        const job = inflight.shift(), rb = reads[job.slot];
        await rb.mapAsync(GPUMapMode.READ, 0, job.k * 4);
        const got = new Uint32Array(rb.getMappedRange(0, job.k * 4).slice(0));
        rb.unmap();
        const fresh = [];
        for (const t of got) {
          ids.push(t);
          if (t === c.eos && !opts.ignoreEos) { stopped = "eos"; break; }
          fresh.push(t);
        }
        if (opts.onTokens && fresh.length) opts.onTokens(fresh, ids);
        if (!stopped && opts.stopOnLoop && loops(ids)) stopped = "loop";
        if (!stopped && aborted()) stopped = "abort";
        if (!stopped && produced >= maxTokens && !inflight.length) stopped = "max";
      }
    } finally {
      for (const j of inflight) { try { await reads[j.slot].mapAsync(GPUMapMode.READ); reads[j.slot].unmap(); } catch (e) { /* device lost */ } }
      if (dec) this._free(dec);
    }
    if (ids[ids.length - 1] === c.eos && !opts.ignoreEos) ids.pop();
    const res = this._result(ids, stopped, prefillMs, performance.now() - t1, P, seed);
    if (this._cap) {
      const cp = this._cap;
      try { res.capture = { layers: cp.layers, every: cp.every, rows: cp.rows, H: c.H, data: await this.read(cp.buf, cp.layers.length * cp.rows * c.H) }; }
      finally { cp.buf.destroy(); this._cap = null; }
    }
    return res;
  }

  _result(ids, stopped, prefillMs, decodeMs, promptTokens, seed) {
    return { ids: Int32Array.from(ids), prefillMs, decodeMs, tokPerS: ids.length > 1 && decodeMs > 0 ? (ids.length - 1) / (decodeMs / 1000) : 0,
      stopped, promptTokens, seed };
  }

  destroy() {
    for (const x of this.owned) x.destroy();
    this.owned = [];
    if (this.kv) for (const l of this.kv) { l.K.destroy(); l.V.destroy(); }
    this.kv = null; this.kvCap = 0;
  }
}

export default Decoder;
