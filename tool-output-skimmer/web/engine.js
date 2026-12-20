// SkimmerEngine: Ettin-17m (ModernBERT) as a per-token scorer, in hand-written WGSL.
//
//   const eng = await SkimmerEngine.create(device, manifest, weightsBin, { maxTokens: 2048, maxSeqs: 4 });
//   const logits = await eng.score([{ ids }, ...]);   // one Float32Array per sequence: a logit for every token
//
// This is browser-decider's DeciderEngine (itself ettin-native's SmallEngine) with the decision head swapped
// for a single linear layer (256 -> 1) that run/pack_web.py saves, applied to every token's final hidden
// state. The page turns token logits into line scores. run/pack_web.py's `Ref` is the NumPy spec this follows.

// Shared kernels: oaustegard/webgpu-kit v0.1.0, vendored with a lock in ./webgpu-kit/ (upgrade with its vendor.py).
import { SeqEngine } from "./webgpu-kit/runtime.js";
import { KERNELS, attentionLong, embed, gated, matmul, norm, rope, ropeTable } from "./webgpu-kit/kernels.js";

const MAX_SEQ = 1024;   // decisions run to ~700 tokens; attentionLong holds 1024 keys

const NONE = 0xffffffff;
const HEADER = /* wgsl */ `
struct P { a: vec4<u32>, b: vec4<u32>, f: vec4<f32> };
struct Dyn { n: vec4<u32> };
@group(0) @binding(0) var<uniform> p: P;
@group(0) @binding(1) var<uniform> dn: Dyn;
`;
const BYTE = /* wgsl */ `
fn wbyte(i: u32) -> u32 { return (W[i >> 2u] >> ((i & 3u) * 8u)) & 255u; }
fn wf16(byteOff: u32) -> f32 { return unpack2x16float(W[byteOff >> 2u])[(byteOff >> 1u) & 1u]; }
`;

export class SkimmerEngine extends SeqEngine {
  static create(device, manifest, data, opts = {}) {
    return super.create(device, structuredClone(manifest), data, opts);
  }

  constructor(device, manifest, opts) {
    super(device, manifest, { ...opts, maxSeq: MAX_SEQ });
    this.dim = manifest.hidden;
  }

  async _build(bytes) {
    const m = this.m, T = this.maxTokens;
    const H = m.hidden, nh = m.heads, D = H / nh, I = m.inter;
    if (m.arch !== "modernbert" || m.table.bits !== 4 || H % 32) throw new Error("unexpected manifest");
    bytes = this.uploadPacked(bytes);
    const f32 = (t) => new Float32Array(bytes.buffer, bytes.byteOffset + t.offset, t.length / 4).slice();
    this.head = { w: f32(m.head.w), b: m.head.b };

    const U = GPUBufferUsage, buf = (n, label, extra) => this.buf(n, label, extra);
    const half = D / 2;
    this.rope = this.upload(ropeTable([m.theta_global, m.theta_local], D, MAX_SEQ), "rope");
    const B_ = {
      tok: buf(T * 4, "tok", U.COPY_DST), seqs: buf(this.maxSeqs * 4, "seqs", U.COPY_DST),
      e: buf(T * H, "e"), h: buf(T * H, "h"), a: buf(T * H, "a"), o: buf(T * H, "o"),
      qkv: buf(T * 3 * H, "qkv"), u: buf(T * 2 * I, "u"), g: buf(T * I, "g"),
      out: buf(4, "out"),   // SeqEngine.create wants this.b.out; the final hidden states are read from b.a
    };
    this.b = B_;
    this.shaders = { ...KERNELS };
    const word = (t) => { if (t.offset % 4) throw new Error("unaligned f32 tensor"); return t.offset / 4; };

    const lins = [];
    const walk = (o) => { if (o && typeof o === "object") { if (o.q && o.s) lins.push(o); else Object.values(o).forEach(walk); } };
    walk(m.layers);
    let words = 0;
    for (const w of lins) { if (w.K % 32 || w.N % 32) throw new Error("matmul shape"); w._wt = words; words += w.N * w.K / 4; }
    const wt = new Int8Array(words * 4);
    for (const w of lins) {
      const src = new Int8Array(bytes.buffer, bytes.byteOffset + w.q.offset, w.K * w.N), dst = w._wt * 4;
      for (let k = 0; k < w.K; k++) for (let n = 0; n < w.N; n++) wt[dst + n * w.K + k] = src[k * w.N + n];
    }
    this.Wt = this.upload(wt, "int8 weights [N, K]");
    const mm = (w, X, Y, mode = 0) => matmul(this, { fmt: "i8", offs: [w._wt, word(w.s)], N: w.N, K: w.K }, this.W, X, Y,
      { rowsSel: 0, bias: NONE, gelu: !!(mode & 1), accumulate: !!(mode & 2), Wt: this.Wt });
    const ln = (w, X, Y) => norm(this, "ln", this.W, word(w), X, Y, { D: H, eps: m.eps, bOff: NONE, mode: 0, rowsSel: 0 });

    const tb = m.table;
    embed(this, this.W, B_.e, { fmt: "t4", codes: tb.codes.offset, scales: tb.scales.offset }, { H });
    ln(m.emb_norm, B_.e, B_.h);
    for (const L of m.layers) {
      let X = B_.h;
      if (L.attn_norm) { ln(L.attn_norm, B_.h, B_.a); X = B_.a; }
      mm(L.Wqkv, X, B_.qkv);
      rope(this, this.rope, B_.qkv, { nh, hd: D, maxSeq: MAX_SEQ, tables: 2, sel: L.global ? 0 : 1, parts: 2, stride: 3 * H });
      attentionLong(this, B_.qkv, B_.o, { nh, hd: D, window: L.global ? 0 : m.window });
      mm(L.Wo, B_.o, B_.h, 2);
      ln(L.mlp_norm, B_.h, B_.a);
      mm(L.Wi, B_.a, B_.u);
      gated(this, B_.u, B_.u, B_.g, { I, sa: 2 * I, sb: 2 * I, ob: I });
      mm(L.Wo_mlp, B_.g, B_.h, 2);
    }
    ln(m.final_norm, B_.h, B_.a);
  }

  // seqs: [{ ids }], each at most 1,024 tokens, all together at most maxTokens. Returns one Float32Array of
  // per-token logits per sequence.
  async score(seqs) {
    const H = this.m.hidden, T = seqs.reduce((n, s) => n + s.ids.length, 0);
    const enc = this.device.createCommandEncoder();
    this._record(enc, seqs.map((s) => s.ids));
    const n = T * H * 4;
    if (!this.readTok) {
      this.readTok = this.device.createBuffer({ size: this.maxTokens * H * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST, label: "readback tokens" });
      this._owned.push(this.readTok);
    }
    enc.copyBufferToBuffer(this.b.a, 0, this.readTok, 0, n);
    this.device.queue.submit([enc.finish()]);
    await this.readTok.mapAsync(GPUMapMode.READ, 0, n);
    const rows = new Float32Array(this.readTok.getMappedRange(0, n).slice(0));
    this.readTok.unmap();
    const { w, b } = this.head, out = [];
    let r = 0;
    for (const s of seqs) {
      const z = new Float32Array(s.ids.length);
      for (let t = 0; t < z.length; t++, r++) {
        let v = b;
        const o = r * H;
        for (let k = 0; k < H; k++) v += w[k] * rows[o + k];
        z[t] = v;
      }
      out.push(z);
    }
    return out;
  }
}
