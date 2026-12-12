// LoRA training of the packed Ettin-17m embedder (e17c-t4-w8L63) in WebGPU compute shaders.
//
// The frozen base is the package the embedder pages load (manifest.json + model.onnx: int8 matmuls with
// a scale per output column, a 4-bit token table), dequantized to f32 once on upload. Forward: table ->
// LayerNorm -> 7 ModernBERT layers -> final LayerNorm -> mean pool over real tokens -> dense 256 -> 768.
// Trainable: a rank-r LoRA on every Wqkv, Wo, Wi and Wo_mlp. The dense matrix (the head) stays the base
// model's, so an adapter is the LoRA alone: 22,400 numbers per rank. One flat parameter vector holds it
// in run/model.py's layout: per layer, A [r, K] then B [N, r] for each target. `trainer.layout` lists it.
//
// Loss: in-batch-negatives InfoNCE (_lib/wgsl/train/nce.js). A batch is P queries followed by their P
// passages, padded to the longest. The layer forward and backward passes are ettin-wgsl-train's
// (web/train.js there: checkpointing, attention backward in two passes, split-K LoRA gradients, AdamW
// with global-norm clipping); pooling and its backward are lifesci-ettin's distill.js. New here is only
// their combination: LoRA layers under a pooled contrastive loss with nothing else trainable.
//
// embed(seqs) runs the forward pass alone and returns unit rows, so a page can index a corpus with the
// adapter it has just trained without a second engine.

import { SMAX, SpecRunner } from "../../_lib/wgsl/train/spec.js";
import { fullKernels } from "../../_lib/wgsl/train/kernels.js";
import { recordNce } from "../../_lib/wgsl/train/nce.js";

const KCHUNK = 256;         // rows per split-K slice
export const TARGETS = ["Wqkv", "Wo", "Wi", "Wo_mlp"];
const USED = ["embed", "ln", "ln_bwd", "mm", "sumz", "copy", "rope", "rope_bwd", "attn", "attn_bq", "attn_bkv", "geglu", "geglu_bwd",
  "pool", "unpool", "l2n", "nce", "nce_sum", "l2n_bwd", "sqsum", "norm", "adamw"];

const f16 = (h) => {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : e === 31 ? (m ? NaN : s * Infinity) : s * (1 + m / 1024) * 2 ** (e - 15);
};

// The flat adapter layout for a manifest: [{ name, offset, shape }], and its length.
export function layoutFor(manifest, rank, targets = TARGETS) {
  const lay = [];
  let n = 0;
  manifest.layers.forEach((Ly, i) => {
    for (const t of TARGETS) {
      if (!targets.includes(t)) continue;
      const { K, N } = Ly[t];
      lay.push({ name: `L${i}.${t}.A`, offset: n, shape: [rank, K] }); n += rank * K;
      lay.push({ name: `L${i}.${t}.B`, offset: n, shape: [N, rank] }); n += N * rank;
    }
  });
  return { layout: lay, n };
}

// A fresh adapter: A uniform in +-1/sqrt(K) (PyTorch's kaiming_uniform_(a=sqrt(5))), B zero. rand() in [0, 1).
export function initAdapter(manifest, rank, rand = Math.random, targets = TARGETS) {
  const { layout, n } = layoutFor(manifest, rank, targets);
  const p = new Float32Array(n);
  for (const t of layout) {
    if (!t.name.endsWith(".A")) continue;
    const bound = 1 / Math.sqrt(t.shape[1]);
    for (let i = 0; i < t.shape[0] * t.shape[1]; i++) p[t.offset + i] = (rand() * 2 - 1) * bound;
  }
  return p;
}

export class EmbedLoraTrainer extends SpecRunner {
  // opts: { manifest, weights (model.onnx bytes), maxSeqs (rows in a batch: 2 P), maxLen (tokens per row), rank, alpha, targets }
  static async create(device, opts) {
    const t = new EmbedLoraTrainer(device, opts);
    await t.#init();
    return t;
  }

  constructor(device, { manifest, weights, maxSeqs = 64, maxLen = 128, rank = 2, alpha = 2 * rank, targets = TARGETS }) {
    super(device, { maxSlots: 2048 });
    this.man = manifest;
    this.wbytes = weights instanceof Uint8Array ? weights : new Uint8Array(weights);
    const H = manifest.hidden, NH = manifest.heads;
    this.C = { H, NH, D: H / NH, I: manifest.inter, L: manifest.layers.length, OUT: manifest.dim, r: rank, s: alpha / rank };
    if (targets.some((t) => !TARGETS.includes(t))) throw new Error(`targets must be among ${TARGETS}`);
    this.targets = TARGETS.filter((t) => targets.includes(t));
    if (manifest.arch !== "modernbert" || H !== 256 || this.C.D !== 64 || manifest.table.bits !== 4) throw new Error("expected the packed Ettin-17m embedder (hidden 256, head dim 64, 4-bit table)");
    if (maxSeqs % 2) throw new Error("maxSeqs must be even: queries then their passages");
    if (maxLen > SMAX) throw new Error(`maxLen ${maxLen} > ${SMAX}`);
    this.max = { R: maxSeqs * maxLen, B: maxSeqs, S: maxLen };
  }

  async #init() {
    const { H, I, L, r, NH, D, OUT } = this.C, m = this.man, R = this.max.R, B = this.max.B;
    const all = fullKernels(this.C);
    await this.compile(Object.fromEntries(USED.map((k) => [k, all[k]])));

    // frozen weights, dequantized, PyTorch's [out, in]: norms, per layer Wqkv / Wo / Wi / Wo_mlp, dense
    const tf = (rec) => new Float32Array(this.wbytes.buffer.slice(this.wbytes.byteOffset + rec.offset, this.wbytes.byteOffset + rec.offset + rec.length));
    const tu8 = (rec) => this.wbytes.slice(rec.offset, rec.offset + rec.length);
    const lin = (w) => {   // file: q [K, N] int8, s [N] -> f32 [N, K]
      const q = new Int8Array(tu8(w.q).buffer), s = tf(w.s), out = new Float32Array(w.N * w.K);
      for (let k = 0; k < w.K; k++) for (let n = 0; n < w.N; n++) out[n * w.K + k] = Math.fround(q[k * w.N + n] * s[n]);
      return out;
    };
    const parts = [], off = {};
    let n = 0;
    const put = (name, arr) => { off[name] = n; parts.push(arr); n += arr.length; };
    put("emb_norm", tf(m.emb_norm));
    put("final_norm", tf(m.final_norm));
    m.layers.forEach((Ly, i) => {
      if (Ly.attn_norm) put(`L${i}.attn_norm`, tf(Ly.attn_norm));
      put(`L${i}.Wqkv`, lin(Ly.Wqkv));
      put(`L${i}.Wo`, lin(Ly.Wo));
      put(`L${i}.mlp_norm`, tf(Ly.mlp_norm));
      put(`L${i}.Wi`, lin(Ly.Wi));
      put(`L${i}.Wo_mlp`, lin(Ly.Wo_mlp));
    });
    if (m.dense.N !== OUT || m.dense.K !== H || m.dense.b) throw new Error("expected a bias-free hidden -> dim dense head");
    put("dense", lin(m.dense));
    const wb = new Float32Array(n);
    let o = 0;
    for (const a of parts) { wb.set(a, o); o += a.length; }
    this.woff = off;
    this.WB = this.buf("WB", wb.length, wb);
    const T = m.table, codes = tu8(T.codes);
    this.CODES = this.buf("CODES", codes.length / 4, new Uint32Array(codes.buffer, codes.byteOffset, codes.length / 4));
    const sh = new Uint16Array(tu8(T.scales).buffer), sc = new Float32Array(sh.length);
    for (let i = 0; i < sh.length; i++) sc[i] = f16(sh[i]);
    this.SCALES = this.buf("SCALES", sc.length, sc);
    // RoPE cos / sin [SMAX, D/2], computed the way PyTorch does it in float32
    const half = D / 2, cs = new Float32Array(2 * SMAX * half), fr = Math.fround;
    if (m.theta_global !== m.theta_local) throw new Error("separate local / global RoPE tables not implemented");
    for (let j = 0; j < half; j++) {
      const inv = fr(1 / fr(m.theta_global ** fr((2 * j) / D)));
      for (let p = 0; p < SMAX; p++) { const a = fr(p * inv); cs[p * half + j] = Math.cos(a); cs[SMAX * half + p * half + j] = Math.sin(a); }
    }
    this.CS = this.buf("CS", cs.length, cs);

    const { layout, n: pn } = layoutFor(m, r, this.targets);
    this.layout = layout;
    this.poff = Object.fromEntries(layout.map((x) => [x.name, x.offset]));
    this.nParams = pn;
    for (const nm of ["PRM", "GRD", "AM", "AV"]) this[nm] = this.buf(nm, pn);
    this.NPART = 64;
    this.PARTN = this.buf("PARTN", this.NPART);
    this.NRM = this.buf("NRM", 4);

    this.XS = Array.from({ length: L + 1 }, (_, i) => this.buf(`x${i}`, R * H));
    const A = (name, size) => { this[name] = this.buf(name, size); };
    A("Hn", R * H); A("ST1", 2 * R); A("QKV", R * 3 * H); A("QR", R * 2 * H); A("O", R * H); A("LSE", R * NH);
    A("XM", R * H); A("H2", R * H); A("ST2", 2 * R); A("U", R * 2 * I); A("G", R * I);
    A("T1", R * r); A("T2", R * r); A("T3", R * r); A("T4", R * r);
    A("DXA", R * H); A("DXB", R * H); A("DG", R * I); A("DU", R * 2 * I); A("DT", R * r); A("DH2", R * H); A("DO", R * H);
    A("DH", R * H); A("DXM", R * H); A("DQR", R * 2 * H); A("DQKV", R * 3 * H); A("DD", R * NH);
    this.ZMAX = Math.ceil(R / KCHUNK);
    A("PART", this.ZMAX * 3 * H * r);
    A("HF", R * H); A("STF", 2 * R); A("DHF", R * H);
    A("PL", B * H); A("Y", B * OUT); A("DY", B * OUT); A("DPL", B * H);
    A("YN", B * OUT); A("NR", B); A("DYN", B * OUT); A("SIM", (B / 2) ** 2); A("DS", (B / 2) ** 2); A("LROW", B / 2);
    this.IDS = this.buf("IDS", R);
    this.LENS = this.buf("LENS", B);
    this.LOSS = this.buf("LOSS", 4096);
  }

  setParams(flat) {
    if (flat.length !== this.nParams) throw new Error(`params: ${flat.length} != ${this.nParams}`);
    this.device.queue.writeBuffer(this.PRM, 0, flat);
    this.clear(this.AM);
    this.clear(this.AV);
  }

  // batch: { ids [B*S] (padded), B, S, lens [B] }
  loadBatch(bt) {
    const q = this.device.queue;
    if (bt.B > this.max.B || bt.S > this.max.S) throw new Error(`batch ${bt.B}x${bt.S} exceeds the trainer's ${this.max.B}x${this.max.S}`);
    q.writeBuffer(this.IDS, 0, Uint32Array.from(bt.ids));
    q.writeBuffer(this.LENS, 0, Uint32Array.from(bt.lens));
    this.b = { R: bt.B * bt.S, B: bt.B, S: bt.S };
  }

  // Y (=|+=) X W^T for a frozen W [N, K] at WB offset
  #lin(X, wname, N, Kin, Y, R, acc = 0) {
    this.op("mm", [X, this.WB, Y], { M: R, N, K: Kin, kChunk: Kin, aOff: 0, aRS: Kin, aCS: 1, bOff: this.woff[wname], bRS: 1, bCS: Kin,
      cOff: 0, cRS: N, cCS: 1, acc, alpha: 1 }, [Math.ceil(N / 64), Math.ceil(R / 64), 1]);
  }

  // dX (=|+=) dY W for a frozen W [N, K]
  #linT(DY, wname, N, Kin, DX, R, acc = 0) {
    this.op("mm", [DY, this.WB, DX], { M: R, N: Kin, K: N, kChunk: N, aOff: 0, aRS: N, aCS: 1, bOff: this.woff[wname], bRS: Kin, bCS: 1,
      cOff: 0, cRS: Kin, cCS: 1, acc, alpha: 1 }, [Math.ceil(Kin / 64), Math.ceil(R / 64), 1]);
  }

  #has(pfx) { return this.targets.includes(pfx.split(".")[1]); }

  // LoRA forward: T = X A^T, Y += s T B^T
  #loraF(X, pfx, N, Kin, T, Y, R, tOnly = false) {
    if (!this.#has(pfx)) return;
    const { r, s } = this.C;
    this.op("mm", [X, this.PRM, T], { M: R, N: r, K: Kin, kChunk: Kin, aRS: Kin, aCS: 1, bOff: this.poff[pfx + ".A"], bRS: 1, bCS: Kin, cRS: r, cCS: 1, alpha: 1 },
      [1, Math.ceil(R / 64), 1]);
    if (tOnly) return;
    this.op("mm", [T, this.PRM, Y], { M: R, N, K: r, kChunk: r, aRS: r, aCS: 1, bOff: this.poff[pfx + ".B"], bRS: 1, bCS: r, cRS: N, cCS: 1, acc: 1, alpha: s },
      [Math.ceil(N / 64), Math.ceil(R / 64), 1]);
  }

  // split-K product into GRD: G[name] ([M, N] row-major) = alpha * op(A) op(B), summed over the R rows
  #gradK(A, B, name, M, N, R, a, b, alpha) {
    const Z = Math.ceil(R / KCHUNK);
    this.op("mm", [A, B, this.PART], { M, N, K: R, kChunk: KCHUNK, ...a, ...b, cOff: 0, cRS: N, cCS: 1, cZS: M * N, alpha: 1 },
      [Math.ceil(N / 64), Math.ceil(M / 64), Z]);
    this.op("sumz", [this.PART, this.GRD], { M, N, Z, cOff: this.poff[name], cRS: N, cCS: 1, alpha }, Math.ceil((M * N) / 256));
  }

  // LoRA backward. DY [R, N]: gradient of the LoRA'd output; X [R, K] its input; T = X A^T.
  // Writes dA, dB into GRD; DT = s DY B; DX += DT A (when DX given).
  #loraB(DY, X, T, pfx, N, Kin, R, DX) {
    if (!this.#has(pfx)) return;
    const { r, s } = this.C;
    this.op("mm", [DY, this.PRM, this.DT], { M: R, N: r, K: N, kChunk: N, aRS: N, aCS: 1, bOff: this.poff[pfx + ".B"], bRS: r, bCS: 1, cRS: r, cCS: 1, alpha: s },
      [1, Math.ceil(R / 64), 1]);
    this.#gradK(DY, T, pfx + ".B", N, r, R, { aOff: 0, aRS: 1, aCS: N }, { bOff: 0, bRS: r, bCS: 1 }, s);
    this.#gradK(this.DT, X, pfx + ".A", r, Kin, R, { aOff: 0, aRS: 1, aCS: r }, { bOff: 0, bRS: Kin, bCS: 1 }, 1);
    if (DX) this.op("mm", [this.DT, this.PRM, DX], { M: R, N: Kin, K: r, kChunk: r, aRS: r, aCS: 1, bOff: this.poff[pfx + ".A"], bRS: Kin, bCS: 1, cRS: Kin, cCS: 1, acc: 1, alpha: 1 },
      [Math.ceil(Kin / 64), Math.ceil(R / 64), 1]);
  }

  // forward of layer i from XS[i]; writes XS[i+1] unless recompute
  #layer(i, recompute = false) {
    const { H, I } = this.C, { R, S } = this.b, Ly = this.man.layers[i], X = this.XS[i], eps = this.man.eps;
    let h = X;
    if (Ly.attn_norm) { this.op("ln", [X, this.WB, this.Hn, this.ST1], { R, eps, wOff: this.woff[`L${i}.attn_norm`] }, R); h = this.Hn; }
    this.#lin(h, `L${i}.Wqkv`, 3 * H, H, this.QKV, R);
    this.#loraF(h, `L${i}.Wqkv`, 3 * H, H, this.T1, this.QKV, R);
    this.op("rope", [this.QKV, this.CS, this.QR], { R, S, sinOff: SMAX * (this.C.D / 2) }, R);
    const att = { R, S, isLocal: Ly.global ? 0 : 1, win: this.man.window >> 1 };
    this.op("attn", [this.QR, this.QKV, this.LENS, this.O, this.LSE], att, R * this.C.NH);
    this.op("copy", [X, this.XM], { n: R * H }, Math.ceil((R * H) / 256));
    this.#lin(this.O, `L${i}.Wo`, H, H, this.XM, R, 1);
    this.#loraF(this.O, `L${i}.Wo`, H, H, this.T2, this.XM, R);
    this.op("ln", [this.XM, this.WB, this.H2, this.ST2], { R, eps, wOff: this.woff[`L${i}.mlp_norm`] }, R);
    this.#lin(this.H2, `L${i}.Wi`, 2 * I, H, this.U, R);
    this.#loraF(this.H2, `L${i}.Wi`, 2 * I, H, this.T3, this.U, R);
    this.op("geglu", [this.U, this.G], { n: R * I }, Math.ceil((R * I) / 256));
    if (recompute) { this.#loraF(this.G, `L${i}.Wo_mlp`, H, I, this.T4, null, R, true); return { h, att }; }
    this.op("copy", [this.XM, this.XS[i + 1]], { n: R * H }, Math.ceil((R * H) / 256));
    this.#lin(this.G, `L${i}.Wo_mlp`, H, I, this.XS[i + 1], R, 1);
    this.#loraF(this.G, `L${i}.Wo_mlp`, H, I, this.T4, this.XS[i + 1], R);
    return { h, att };
  }

  // forward to the unnormalised dim-d outputs in Y [B, OUT]
  forward() {
    const { R, B, S } = this.b, { H, OUT, L } = this.C, eps = this.man.eps;
    this.op("embed", [this.IDS, this.CODES, this.SCALES, this.WB, this.XS[0]], { R, eps, wOff: this.woff.emb_norm }, R);
    for (let i = 0; i < L; i++) this.#layer(i);
    this.op("ln", [this.XS[L], this.WB, this.HF, this.STF], { R, eps, wOff: this.woff.final_norm }, R);
    this.op("pool", [this.HF, this.LENS, this.PL], { B, S }, B);
    this.op("mm", [this.PL, this.WB, this.Y], { M: B, N: OUT, K: H, kChunk: H, aOff: 0, aRS: H, aCS: 1, bOff: this.woff.dense, bRS: 1, bCS: H, cOff: 0, cRS: OUT, cCS: 1, alpha: 1 },
      [Math.ceil(OUT / 64), Math.ceil(B / 64), 1]);
  }

  // forward, InfoNCE loss (written to LOSS[slot]) and every gradient into GRD. scale = 1 / temperature.
  forwardBackward({ slot = 0, scale = 20 } = {}) {
    const { H, I, L, NH, OUT } = this.C, { R, S, B } = this.b;
    if (B % 2) throw new Error("the batch must be P queries followed by their P passages");
    this.forward();
    recordNce(this, { P: B / 2, scale, slot });
    // dense (frozen): dPL = DY W; then mean pool and the final LayerNorm
    this.op("mm", [this.DY, this.WB, this.DPL], { M: B, N: H, K: OUT, kChunk: OUT, aOff: 0, aRS: OUT, aCS: 1, bOff: this.woff.dense, bRS: H, bCS: 1, cOff: 0, cRS: H, cCS: 1, alpha: 1 },
      [Math.ceil(H / 64), Math.ceil(B / 64), 1]);
    this.op("unpool", [this.DPL, this.LENS, this.DHF], { R, S }, R);
    let dxo = this.DXA, dxi = this.DXB;
    this.op("ln_bwd", [this.XS[L], this.STF, this.WB, this.DHF, dxo], { R, wOff: this.woff.final_norm }, R);
    for (let i = L - 1; i >= 0; i--) {
      const Ly = this.man.layers[i], X = this.XS[i], pf = `L${i}.`;
      const { h, att } = this.#layer(i, true);
      // MLP
      this.#linT(dxo, pf + "Wo_mlp", H, I, this.DG, R);
      this.#loraB(dxo, this.G, this.T4, pf + "Wo_mlp", H, I, R, this.DG);
      this.op("geglu_bwd", [this.U, this.DG, this.DU], { n: R * I }, Math.ceil((R * I) / 256));
      this.#linT(this.DU, pf + "Wi", 2 * I, H, this.DH2, R);
      this.#loraB(this.DU, this.H2, this.T3, pf + "Wi", 2 * I, H, R, this.DH2);
      this.op("copy", [dxo, this.DXM], { n: R * H }, Math.ceil((R * H) / 256));
      this.op("ln_bwd", [this.XM, this.ST2, this.WB, this.DH2, this.DXM], { R, wOff: this.woff[pf + "mlp_norm"], acc: 1 }, R);
      // attention
      this.#linT(this.DXM, pf + "Wo", H, H, this.DO, R);
      this.#loraB(this.DXM, this.O, this.T2, pf + "Wo", H, H, R, this.DO);
      this.op("attn_bq", [this.QR, this.QKV, this.LENS, this.LSE, this.DO, this.O, this.DQR, this.DD], att, R * NH);
      this.op("attn_bkv", [this.QR, this.QKV, this.LENS, this.LSE, this.DO, this.DD, this.DQR, this.DQKV], att, R * NH);
      this.op("rope_bwd", [this.DQR, this.CS, this.DQKV], { R, S, sinOff: SMAX * (this.C.D / 2) }, R);
      const needDX = i > 0;
      if (needDX) this.#linT(this.DQKV, pf + "Wqkv", 3 * H, H, this.DH, R);
      this.#loraB(this.DQKV, h, this.T1, pf + "Wqkv", 3 * H, H, R, needDX ? this.DH : null);
      if (needDX) {
        this.op("copy", [this.DXM, dxi], { n: R * H }, Math.ceil((R * H) / 256));
        if (Ly.attn_norm) this.op("ln_bwd", [X, this.ST1, this.WB, this.DH, dxi], { R, wOff: this.woff[pf + "attn_norm"], acc: 1 }, R);
        else this.op("copy", [this.DH, dxi], { n: R * H, acc: 1 }, Math.ceil((R * H) / 256));
        [dxo, dxi] = [dxi, dxo];
      }
    }
  }

  // AdamW with global-norm clipping, PyTorch's update order. step counts from 1.
  adamStep({ lr, wd = 0.01, step, clip = 1.0, b1 = 0.9, b2 = 0.999, eps = 1e-8 }) {
    const n = this.nParams;
    this.op("sqsum", [this.GRD, this.PARTN], { n }, this.NPART);
    this.op("norm", [this.PARTN, this.NRM], { n: this.NPART }, 1);
    this.op("adamw", [this.PRM, this.GRD, this.AM, this.AV, this.NRM], { n, headOff: n, lr, lrHead: lr, wd, b1, b2, eps,
      bc1: 1 - b1 ** step, bc2s: Math.sqrt(1 - b2 ** step), clip }, Math.ceil(n / 256));
  }

  // Unit vectors [n * OUT] for token-id arrays, with the current adapter. Batches are sorted by length.
  async embed(seqs, onProgress = null) {
    const { OUT } = this.C, pad = this.man.pad ?? 0;
    const order = seqs.map((_, i) => i).sort((a, b) => seqs[a].length - seqs[b].length);
    const out = new Float32Array(seqs.length * OUT);
    for (let i = 0; i < order.length; i += this.max.B) {
      const idx = order.slice(i, i + this.max.B), S = Math.max(...idx.map((j) => seqs[j].length));
      if (S > this.max.S) throw new Error(`a sequence of ${S} tokens exceeds maxLen ${this.max.S}`);
      const ids = new Uint32Array(idx.length * S).fill(pad), lens = new Uint32Array(idx.length);
      idx.forEach((j, b) => { ids.set(seqs[j], b * S); lens[b] = seqs[j].length; });
      this.loadBatch({ ids, B: idx.length, S, lens });
      this.forward();
      const y = await this.read(this.Y, idx.length * OUT);
      idx.forEach((j, b) => {
        let n = 0;
        for (let k = 0; k < OUT; k++) n += y[b * OUT + k] ** 2;
        n = Math.sqrt(n) || 1;
        for (let k = 0; k < OUT; k++) out[j * OUT + k] = y[b * OUT + k] / n;
      });
      onProgress?.(Math.min(order.length, i + idx.length), order.length);
    }
    return out;
  }
}
