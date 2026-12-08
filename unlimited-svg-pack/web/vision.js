// The vision encoder of Unlimited-SVG ("DeepEncoder") on hand-written WebGPU kernels (vision-kernels.js).
//
//   const vis = await Vision.create(device, pack, { size: 2048 });   // pack: web/pack.js; size: a multiple of 64
//   const rows = await vis.encode(pixels);   // Float32Array [3 * S * S], planar RGB normalized to mean 0.5 std 0.5
//                                            // -> GPUBuffer f32 [q (q + 1) + 1, 1280], q = S / 64 (vis.rows, vis.dim)
//
// What it computes, for a g x g grid of 16-pixel patches (g = S / 16):
//   SAM ViT-B   patch embedding + the 64 x 64 position table resampled to g x g (bicubic, antialiased), 12 blocks
//               of width 768 with 12 heads of 64: eight attend inside 14 x 14 windows (the grid zero-padded to a
//               multiple of 14 after norm1, so a padded token's q, k, v are the qkv bias) and blocks 2, 5, 8, 11
//               over all g^2 tokens; every block adds the decomposed relative-position bias
//               q . Rh[qh - kh] + q . Rw[qw - kw] to its scores. Then the neck (1 x 1 conv to 256, LayerNorm2d,
//               3 x 3 conv, LayerNorm2d) and two stride-2 3 x 3 convs to 512 and 1024 channels: q x q tokens.
//   CLIP-L      24 pre-norm layers of width 1024 (16 heads of 64, quick-GELU) over [class token | the SAM tokens]
//               plus its 16 x 16 position table resampled to q x q. No final norm.
//   projector   Linear(2048 -> 1280) on [CLIP token | SAM token]; then each grid row gets image_newline appended
//               and view_seperator closes the image: q (q + 1) + 1 rows.
//
// Size-dependent design (S = 2048: 16,384 SAM tokens):
//   * No score matrix is ever stored. Global blocks run one head per dispatch: relbias writes that head's bias
//     table [tokens, 2 g] (16.8 MB at 2048) and the flash-attention kernel adds two entries of it per key.
//   * No buffer is over the default 128 MiB storage binding: qkv is three [tokens + 1, 768] buffers (row `tokens` is
//     the padded token), and the MLP and the 3 x 3 convs run in row chunks through one scratch buffer.
//   * Every dispatch is recorded once in create(); encode() uploads the pixels and replays them. The activation
//     buffers (405 MB at 2048) stay allocated between encodes; release() frees them and keeps the weights, the
//     pipelines and the rows just returned, and the next encode() records the dispatches again.

import { Runner, mm, norm, attention, relbias, windowAttention, grid, resizeTaps, relPosTable,
  PATCHIFY, RESAMPLE, UNFOLD3, CLSROWS, CAT2, IMGROWS, HD, WIN } from "./vision-kernels.js";

const SAM = "model.sam_model.", CLIP = "model.vision_model.";

export class Vision {
  // opts.size: S (default 2048). opts.onProgress(fraction, tensor name) while the weights upload.
  // opts.clipLayersPerSubmit: CLIP layers per queue submit (6).
  // opts.maxBinding: plan as if the device's storage binding limit were this many bytes (tests).
  // After create(): vis.size, vis.rows, vis.dim, vis.dispatches, vis.kinds (dispatches per kernel) and vis.cost
  // (multiply-adds per encode by part).
  static async create(device, pack, opts = {}) {
    const v = new Vision(device, pack, opts);
    await v._load();
    v._plan();
    await v.r.finish();
    return v;
  }

  constructor(device, pack, opts) {
    const S = opts.size ?? 2048, cfg = pack.manifest.config;
    if (!Number.isInteger(S) || S < 64 || S % 64) throw new Error(`Vision: size ${S} must be a multiple of 64`);
    const s = cfg.sam, c = cfg.clip;
    if (s.width / s.heads !== HD || c.width / c.heads !== HD || s.window !== WIN) throw new Error("Vision: the kernels are built for heads of 64 and 14 x 14 windows");
    if (S / s.patch / 4 !== S / 64 || s.down.length !== 2) throw new Error("Vision: expected a 16-pixel patch and two stride-2 convolutions");
    this.dev = device; this.pack = pack; this.opts = opts; this.cfg = cfg;
    this.size = S;
    this.g = S / s.patch;                    // SAM grid side
    this.q = this.g / 4;                     // output grid side
    this.rows = this.q * (this.q + 1) + 1;   // image rows handed to the decoder
    this.dim = cfg.projector.out;
    this.r = new Runner(device);
    this.limit = Math.min(opts.maxBinding ?? Infinity, device.limits.maxStorageBufferBindingSize);
  }

  async _load() {
    const { pack, r, cfg } = this, onProgress = this.opts.onProgress;
    const names = [];
    const mat = (name) => { const w = { name }; names.push(w); return w; };
    const vec = (name) => { const w = { name, vector: true }; names.push(w); return w; };
    const ln = (prefix) => ({ G: vec(prefix + ".weight"), B: vec(prefix + ".bias") });
    const w = this.w = {
      patch: mat(SAM + "patch_embed.proj"), pos: vec(SAM + "pos_embed"),
      blocks: Array.from({ length: cfg.sam.layers }, (_, i) => {
        const L = SAM + `blocks.${i}.`;
        return { ln1: ln(L + "norm1"), qkv: mat(L + "attn.qkv"), relH: vec(L + "attn.rel_pos_h"), relW: vec(L + "attn.rel_pos_w"),
          proj: mat(L + "attn.proj"), ln2: ln(L + "norm2"), lin1: mat(L + "mlp.lin1"), lin2: mat(L + "mlp.lin2") };
      }),
      neck0: mat(SAM + "neck.0"), neck1: ln(SAM + "neck.1"), neck2: mat(SAM + "neck.2"), neck3: ln(SAM + "neck.3"),
      net2: mat(SAM + "net_2"), net3: mat(SAM + "net_3"),
      cls: vec(CLIP + "embeddings.class_embedding"), cpos: vec(CLIP + "embeddings.position_embedding.weight"),
      pre: ln(CLIP + "pre_layrnorm"),
      layers: Array.from({ length: cfg.clip.layers }, (_, i) => {
        const L = CLIP + `transformer.layers.${i}.`;
        return { ln1: ln(L + "layer_norm1"), qkv: mat(L + "self_attn.qkv_proj"), out: mat(L + "self_attn.out_proj"),
          ln2: ln(L + "layer_norm2"), fc1: mat(L + "mlp.fc1"), fc2: mat(L + "mlp.fc2") };
      }),
      prj: mat("model.projector.layers"), nl: vec("model.image_newline"), sep: vec("model.view_seperator"),
    };
    // One tensor at a time in the pack's file order, so each shard is fetched and inflated once and can be dropped.
    const rel = new Set(w.blocks.flatMap((b) => [b.relH, b.relW]));
    let done = 0;
    for (const t of names) {
      if (t.vector) {
        if (rel.has(t)) t.f32 = Float32Array.from(await pack.typed(t.name));   // resized on the host in _plan
        else t.buf = r.data(await pack.bytes(t.name), t.name);
        t.dims = pack.record(t.name).dims;
      } else {
        const rec = pack.record(t.name), a = await pack.arrays(t.name);
        if (!["q4", "i8", "bf16"].includes(rec.fmt)) throw new Error(`${t.name}: unknown matrix format ${rec.fmt}`);
        Object.assign(t, { fmt: rec.fmt, N: rec.N, K: rec.K, G: rec.G || 0, W: r.data(a.w, t.name + ".w"),
          S: a.s ? r.data(a.s, t.name + ".s") : null, B: a.b ? r.data(a.b, t.name + ".b") : null });
      }
      if (onProgress) onProgress(++done / names.length, t.name);
    }
    for (const n of [w.neck1, w.neck3, w.pre, ...w.blocks.flatMap((b) => [b.ln1, b.ln2]), ...w.layers.flatMap((b) => [b.ln1, b.ln2])]) { n.G = n.G.buf; n.B = n.B.buf; }
  }

  // Record every dispatch. this.segments: [{ name, list, out: { buf, rows, cols } }], submitted one by one.
  _plan() {
    const { r, w, cfg, g, q, size: S } = this, sam = cfg.sam, clip = cfg.clip;
    const mark = r.owned.length;   // everything created from here on belongs to the plan, not to the weights
    const T = g * g, E = sam.width, NH = sam.heads, I = sam.mlp, Tc = q * q + 1, Ec = clip.width, Ic = clip.mlp, D = this.dim;
    const cost = this.cost = {};   // multiply-adds per encode, by part
    const count = (part, n) => { cost[part] = (cost[part] || 0) + n; };
    const segs = this.segments = [];
    let list = null;
    const seg = (name, buf, rows, cols) => { list = []; segs.push({ name, list, out: { buf, rows, cols } }); };
    const M = (part, wt, X, Y, o) => { mm(r, list, wt, X, Y, o); count(part, o.T * wt.K * (o.N ?? wt.N)); };
    const step = (kind, src, params, bufs, n) => r.step(list, kind, () => src, params, bufs, grid(n));

    // Rows of the widest matrix (the MLP's hidden layer) that one binding holds, in whole 64-row tiles.
    const cap = Math.floor(this.limit / 4 / I / 64) * 64;
    if (cap < 64) throw new Error(`Vision: a ${this.limit}-byte storage binding cannot hold one 64-row tile of the MLP`);
    const hRows = Math.ceil(T / Math.ceil(T / cap) / 64) * 64;
    const hFloats = Math.max(hRows * I, 3 * S * S, Tc * Ic);
    if (hFloats * 4 > this.limit) throw new Error(`Vision: size ${S} needs a ${hFloats * 4}-byte buffer, over the ${this.limit}-byte storage binding limit`);
    const b = this.b = {
      x: r.buf(T * E, "sam.x"), xn: r.buf((T + 1) * E, "sam.xn"),
      q: r.buf((T + 1) * E, "sam.q"), k: r.buf((T + 1) * E, "sam.k"), v: r.buf((T + 1) * E, "sam.v"),
      h: r.buf(hFloats, "scratch"), tb: r.buf(T * 2 * g, "sam.bias"),
      sam: r.buf(q * q * sam.out, "sam.out"),
      cx: r.buf(Tc * Ec, "clip.x"), cn: r.buf(Tc * Ec, "clip.xn"), cqkv: r.buf(Tc * 3 * Ec, "clip.qkv"),
      prj: r.buf(q * q * D, "proj"), out: r.buf(this.rows * D, "img_rows"),
    };
    const chunks = (rows, K, fn) => { const n = Math.floor(hFloats / K); for (let r0 = 0; r0 < rows; r0 += n) fn(r0, Math.min(n, rows - r0)); };

    // SAM: patch embedding + position table
    seg("sam_patch", b.x, T, E);
    step("patchify", PATCHIFY, { a: [S, sam.patch, 3, g] }, [b.h, b.xn], T * w.patch.K);
    M("sam patch embedding", w.patch, b.xn, b.x, { T });
    const pt = resizeTaps(sam.pos_grid, g);
    step("resample", RESAMPLE, { a: [g, E, sam.pos_grid, pt.M], b: [0, 0] }, [w.pos.buf, r.data(pt.taps, "sam.pos.taps"), b.x], T * E);

    sam.global_attn.forEach((i) => { if (!(i >= 0 && i < sam.layers)) throw new Error("Vision: bad global_attn index"); });
    w.blocks.forEach((L, i) => {
      const global = sam.global_attn.includes(i);
      const R = r.data(relPosTable(L.relH.f32, L.relW.f32, global ? g : WIN), `sam.${i}.rel`);
      seg(`sam_block${i}`, b.x, T, E);
      norm(r, list, L.ln1, b.x, b.xn, { D: E, rows: T, eps: sam.ln_eps });
      const Tp = global ? T : T + 1;   // windowed blocks also need the padded token's q, k, v: row T of xn is zero
      [b.q, b.k, b.v].forEach((Y, j) => M("sam linear", L.qkv, b.xn, Y, { T: Tp, n0: j * E, N: E }));
      if (global) {
        for (let h = 0; h < NH; h++) {
          relbias(r, list, b.q, R, b.tb, { T, G: g, head: h, qs: E });
          attention(r, list, b.q, b.k, b.v, b.xn, { Tq: T, Tk: T, heads: 1, head0: h, qs: E, ks: E, os: E, G: g, TB: b.tb });
        }
        count("sam global attention", T * T * NH * HD * 2 + T * 2 * g * NH * HD);
      } else {
        windowAttention(r, list, b.q, b.k, b.v, R, b.xn, { G: g, heads: NH, stride: E, pad: T });
        const nw = Math.ceil(g / WIN) ** 2, wt = WIN * WIN;
        count("sam window attention", nw * NH * wt * (wt * 2 + 2 * WIN) * HD);
      }
      M("sam linear", L.proj, b.xn, b.x, { T, acc: true });
      norm(r, list, L.ln2, b.x, b.xn, { D: E, rows: T, eps: sam.ln_eps });
      for (let r0 = 0; r0 < T; r0 += hRows) {
        const n = Math.min(hRows, T - r0);
        M("sam linear", L.lin1, b.xn, b.h, { T: n, xrow: r0, act: "gelu" });
        M("sam linear", L.lin2, b.h, b.x, { T: n, yrow: r0, acc: true });
      }
    });

    // neck and the two stride-2 convolutions; q, k, v are free now and hold the feature maps
    seg("sam_out", b.sam, q * q, sam.out);
    const conv3 = (wt, X, Y, wi, stride) => {
      const wo = Math.floor((wi - 1) / stride) + 1, C = wt.K / 9;
      chunks(wo * wo, wt.K, (r0, n) => {
        step("unfold3", UNFOLD3, { a: [wi, C, stride, wo], b: [r0, n] }, [X, b.h], n * wt.K);
        M("sam convolutions", wt, b.h, Y, { T: n, yrow: r0 });
      });
      return wo;
    };
    M("sam convolutions", w.neck0, b.x, b.q, { T });
    norm(r, list, w.neck1, b.q, b.k, { D: sam.neck, rows: T, eps: 1e-6 });
    conv3(w.neck2, b.k, b.q, g, 1);
    norm(r, list, w.neck3, b.q, b.k, { D: sam.neck, rows: T, eps: 1e-6 });
    const g2 = conv3(w.net2, b.k, b.v, g, 2);
    if (conv3(w.net3, b.v, b.sam, g2, 2) !== q) throw new Error("Vision: the convolutions did not end on a q x q grid");

    // CLIP-L over [class | SAM tokens]
    const side = Math.round(Math.sqrt(w.cpos.dims[0] - 1)), ct = resizeTaps(side, q), per = this.opts.clipLayersPerSubmit ?? 6;
    seg("clip_in", b.cx, Tc, Ec);
    step("clsrows", CLSROWS, { a: [q * q, Ec] }, [w.cls.buf, w.cpos.buf, b.sam, b.cn], Tc * Ec);
    step("resample", RESAMPLE, { a: [q, Ec, side, ct.M], b: [1, 1] }, [w.cpos.buf, r.data(ct.taps, "clip.pos.taps"), b.cn], q * q * Ec);
    norm(r, list, w.pre, b.cn, b.cx, { D: Ec, rows: Tc, eps: clip.pre_ln_eps });
    w.layers.forEach((L, i) => {
      if (i % per === 0) seg(i + per >= clip.layers ? "clip_out" : `clip_layer${i + per - 1}`, b.cx, Tc, Ec);
      norm(r, list, L.ln1, b.cx, b.cn, { D: Ec, rows: Tc, eps: clip.ln_eps });
      M("clip linear", L.qkv, b.cn, b.cqkv, { T: Tc });
      attention(r, list, b.cqkv, b.cqkv, b.cqkv, b.cn, { Tq: Tc, Tk: Tc, heads: clip.heads, qs: 3 * Ec, ks: 3 * Ec, ko: Ec, vo: 2 * Ec, os: Ec });
      count("clip attention", Tc * Tc * clip.heads * HD * 2);
      M("clip linear", L.out, b.cn, b.cx, { T: Tc, acc: true });
      norm(r, list, L.ln2, b.cx, b.cn, { D: Ec, rows: Tc, eps: clip.ln_eps });
      M("clip linear", L.fc1, b.cn, b.h, { T: Tc, act: "qgelu" });
      M("clip linear", L.fc2, b.h, b.cx, { T: Tc, acc: true });
    });

    // projector on [CLIP token (without the class row) | SAM token], then the newline and separator rows
    seg("proj_out", b.prj, q * q, D);
    step("cat2", CAT2, { a: [q * q, Ec, sam.out, 1] }, [b.cx, b.sam, b.h], q * q * (Ec + sam.out));
    M("projector", w.prj, b.h, b.prj, { T: q * q });
    seg("img_rows", b.out, this.rows, D);
    step("imgrows", IMGROWS, { a: [q, D] }, [b.prj, w.nl.buf, w.sep.buf, b.out], this.rows * D);

    this.planned = r.owned.splice(mark);
    this.dispatches = segs.reduce((n, s) => n + s.list.length, 0);
    this.kinds = {};
    for (const s of segs) for (const st of s.list) this.kinds[st.kind] = (this.kinds[st.kind] || 0) + 1;
  }

  // pixels: Float32Array [3 * S * S] (planar, normalized). Returns the GPUBuffer of image rows, which the next
  // encode() overwrites; one encode at a time. The dispatches go out as 21 submits (the patch embedding, each SAM
  // block, the convolutions, CLIP's input and four groups of six layers, the projector, the image rows).
  // opts.onProgress(fraction, segment) and opts.signal wait on the GPU after every submit; without them everything
  // is queued at once and awaited once (opts.wait = false skips even that: later submits on the same queue see
  // the rows). opts.tap(name, read, out) is called after each submit with read() -> Float32Array of that
  // segment's activation [out.rows, out.cols]; the parity check reads its intermediates through it.
  async encode(pixels, opts = {}) {
    const S = this.size, dev = this.dev;
    if (!(pixels instanceof Float32Array) || pixels.length !== 3 * S * S) throw new Error(`Vision.encode: pixels must be a Float32Array of 3 x ${S} x ${S} values`);
    if (!this.segments) {   // after release()
      if (this.kept) { this.kept.destroy(); this.kept = null; }
      this._plan();
      await this.r.finish();
    }
    dev.queue.writeBuffer(this.b.h, 0, pixels);
    const n = this.segments.length;
    for (let i = 0; i < n; i++) {
      const s = this.segments[i];
      this.r.submit(s.list);
      if (opts.tap) await opts.tap(s.name, () => this.r.read(s.out.buf, s.out.rows * s.out.cols), s.out);
      if (opts.onProgress || opts.signal) {
        await dev.queue.onSubmittedWorkDone();
        if (opts.onProgress) opts.onProgress((i + 1) / n, s.name);
        if (opts.signal && opts.signal.aborted) throw new DOMException("vision encode aborted", "AbortError");
      }
    }
    if (opts.wait !== false) await dev.queue.onSubmittedWorkDone();
    return this.b.out;
  }

  // Free the activation buffers and the recorded dispatches. The rows the last encode() returned stay valid until
  // the next encode(), which rebuilds the plan (bind groups only: no shader is compiled twice).
  release() {
    if (!this.segments) return;
    for (const x of this.planned) if (x !== this.b.out) x.destroy();
    this.kept = this.b.out;
    this.planned = []; this.segments = null; this.b = null;
  }

  destroy() {
    for (const x of this.planned || []) x.destroy();
    if (this.kept) this.kept.destroy();
    this.planned = []; this.kept = null; this.segments = null;
    this.r.destroy();
  }
}

export default Vision;
