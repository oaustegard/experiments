// LoraEmbedEngine: the packed Ettin-17m embedder with an adapter (web/adapter.js) as a side path, in
// hand-written WGSL. This is ettin-native's SmallEngine (ModernBERT branch) plus adapter-library's LoRA
// side path: every Wqkv / Wo / Wi / Wo_mlp matmul is followed by y += B (A x) as two f32 matmuls
// reading a separate buffer, with the rank zero-padded to 32 for the kernel's tile. The base stays in
// its shipped int8 / 4-bit form, so one 11.6 MB model serves any number of adapters, and setAdapter()
// is one buffer write. Without an adapter the buffer is zero and the vectors are the base model's.
//
//   const eng = await LoraEmbedEngine.create(device, manifest, modelOnnxBytes, { maxTokens: 2048, maxSeqs: 16 });
//   eng.setAdapter(parseAdapter(loraBytes));                // or eng.setAdapter(null) for the base model
//   const vecs = await eng.embed([ids0, ids1, ...]);        // Float32Array[B * 768], unit rows
//
// run/model.py is the PyTorch reference; web/trainer.js's embed() computes the same vectors in f32.

import { MAX_SEQ, NONE, SeqEngine } from "../../_lib/wgsl/runtime.js";
import { KERNELS, attention, embed, gated, l2, matmul, norm, pool, rope, ropeTable } from "../../_lib/wgsl/kernels.js";

const LR = 32;   // LoRA rank as stored on the GPU
const MODS = ["Wqkv", "Wo", "Wi", "Wo_mlp"];

export class LoraEmbedEngine extends SeqEngine {
  static create(device, manifest, data, opts = {}) {
    return super.create(device, structuredClone(manifest), data, opts);
  }

  constructor(device, manifest, opts) {
    super(device, manifest, opts);
    this.dim = manifest.dim;
  }

  async _build(bytes) {
    const m = this.m, T = this.maxTokens, B = this.maxSeqs;
    const H = m.hidden, nh = m.heads, D = H / nh, I = m.inter, dim = m.dim;
    if (m.arch !== "modernbert" || m.table.bits !== 4 || m.dense.N !== dim || D > 64 || H % 32) throw new Error("unexpected manifest");
    bytes = this.uploadPacked(bytes);
    const U = GPUBufferUsage, buf = (n, label, extra) => this.buf(n, label, extra);
    this.rope = this.upload(ropeTable([m.theta_global, m.theta_local], D, MAX_SEQ), "rope");
    const B_ = {
      tok: buf(T * 4, "tok", U.COPY_DST), seqs: buf(B * 4, "seqs", U.COPY_DST),
      e: buf(T * H, "e"), h: buf(T * H, "h"), a: buf(T * H, "a"), o: buf(T * H, "o"),
      qkv: buf(T * 3 * H, "qkv"), u: buf(T * 2 * I, "u"), g: buf(T * I, "g"), lt: buf(T * LR, "lora tmp"),
      pooled: buf(B * H, "pooled"), d: buf(B * dim, "d"), out: buf(B * dim, "out"),
    };
    this.b = B_;
    // LoRA buffer: per layer and module, A [LR, K] then B [N, LR], f32 words
    this.loraLayout = [];
    let lw = 0;
    for (const L of m.layers) {
      const o = {};
      for (const k of MODS) { const K = L[k].K, N = L[k].N; o[k] = { K, N, offA: lw, offB: lw + LR * K }; lw += LR * K + N * LR; }
      this.loraLayout.push(o);
    }
    this.loraWords = lw;
    this.loraW = this.upload(new Float32Array(lw), "lora A/B (zero until setAdapter)");
    this.shaders = { ...KERNELS };
    const word = (t) => { if (t.offset % 4) throw new Error("unaligned f32 tensor"); return t.offset / 4; };
    const lins = [];
    const walk = (o) => { if (o && typeof o === "object") { if (o.q && o.s) lins.push(o); else Object.values(o).forEach(walk); } };
    walk(m);
    let words = 0;
    for (const w of lins) { if (w.K % 32 || w.N % 32) throw new Error("matmul shape"); w._wt = words; words += w.N * w.K / 4; }
    const wt = new Int8Array(words * 4);
    for (const w of lins) {
      const src = new Int8Array(bytes.buffer, bytes.byteOffset + w.q.offset, w.K * w.N), dst = w._wt * 4;
      for (let k = 0; k < w.K; k++) for (let n = 0; n < w.N; n++) wt[dst + n * w.K + k] = src[k * w.N + n];
    }
    this.Wt = this.upload(wt, "int8 weights [N, K]");
    const mm = (w, X, Y, mode = 0, rowsSel = 0) => matmul(this, { fmt: "i8", offs: [w._wt, word(w.s)], N: w.N, K: w.K }, this.W, X, Y,
      { rowsSel, bias: NONE, gelu: false, accumulate: !!(mode & 2), Wt: this.Wt });
    const lora = (i, k, X, Y) => {
      const s = this.loraLayout[i][k];
      matmul(this, { fmt: "f32", offs: [s.offA], N: LR, K: s.K }, this.loraW, X, B_.lt, { rowsSel: 0, bias: NONE });
      matmul(this, { fmt: "f32", offs: [s.offB], N: s.N, K: LR }, this.loraW, B_.lt, Y, { rowsSel: 0, bias: NONE, accumulate: true });
    };
    const ln = (w, X, Y) => norm(this, "ln", this.W, word(w), X, Y, { D: H, eps: m.eps, bOff: NONE, mode: 0, rowsSel: 0 });

    const tb = m.table;
    embed(this, this.W, B_.e, { fmt: "t4", codes: tb.codes.offset, scales: tb.scales.offset }, { H });
    ln(m.emb_norm, B_.e, B_.h);
    m.layers.forEach((L, li) => {
      let X = B_.h;
      if (L.attn_norm) { ln(L.attn_norm, B_.h, B_.a); X = B_.a; }
      mm(L.Wqkv, X, B_.qkv);
      lora(li, "Wqkv", X, B_.qkv);
      rope(this, this.rope, B_.qkv, { nh, hd: D, maxSeq: MAX_SEQ, tables: 2, sel: L.global ? 0 : 1, parts: 2, stride: 3 * H });
      attention(this, B_.qkv, B_.qkv, B_.qkv, B_.o, { nh, hd: D, fused: true, window: L.global ? 0 : m.window });
      mm(L.Wo, B_.o, B_.h, 2);
      lora(li, "Wo", B_.o, B_.h);
      ln(L.mlp_norm, B_.h, B_.a);
      mm(L.Wi, B_.a, B_.u);
      lora(li, "Wi", B_.a, B_.u);
      gated(this, B_.u, B_.u, B_.g, { I, sa: 2 * I, sb: 2 * I, ob: I });
      mm(L.Wo_mlp, B_.g, B_.h, 2);
      lora(li, "Wo_mlp", B_.g, B_.h);
    });
    ln(m.final_norm, B_.h, B_.a);
    pool(this, B_.a, B_.pooled, H);
    mm(m.dense, B_.pooled, B_.d, 0, 1);
    l2(this, B_.d, B_.out, dim);
  }

  // adapter: parseAdapter()'s { header, flat }, or null for the base model. The scale is folded into B.
  setAdapter(adapter) {
    const w = new Float32Array(this.loraWords);
    if (adapter) {
      const { header, flat } = adapter, r = header.rank;
      if (r > LR) throw new Error(`rank ${r} exceeds the engine's ${LR}`);
      if (header.base?.dim !== this.dim) throw new Error("the adapter was trained for a different model");
      for (const t of header.layout) {
        const [, li, mod, ab] = t.name.match(/^L(\d+)\.(\w+)\.([AB])$/) ?? [];
        const s = this.loraLayout[li]?.[mod];
        if (!s) throw new Error(`adapter tensor ${t.name} has no place in this model`);
        if (ab === "A") {
          if (t.shape[0] !== r || t.shape[1] !== s.K) throw new Error(`shape of ${t.name}`);
          w.set(flat.subarray(t.offset, t.offset + r * s.K), s.offA);   // rows 0..r-1 of [LR, K]
        } else {
          if (t.shape[0] !== s.N || t.shape[1] !== r) throw new Error(`shape of ${t.name}`);
          for (let n = 0; n < s.N; n++) for (let j = 0; j < r; j++) w[s.offB + n * LR + j] = header.scale * flat[t.offset + n * r + j];
        }
      }
    }
    this.device.queue.writeBuffer(this.loraW, 0, w);
    this.adapter = adapter?.header ?? null;
  }
}
