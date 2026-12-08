// Parity cases for the decoder's kernels (web/decoder-kernels.js) and for the whole decoder on a tiny random model
// (web/decoder.js), each against a float64 reference in this file.
//
//   node test/decoder_ops.mjs [filter]      # headless Chromium on SwiftShader; exits 1 if a case fails
//
// In a page: const { runOps } = await import("./decoder_ops.mjs"); const results = await runOps(device, { only, log });
// A kernel case passes when max |gpu - ref| <= tol * max |ref| (tol 1e-4; 1.5e-3 where the output is stored as
// fp16) and every integer output (expert ids, token ids, row lists) is equal. The reference rounds the cached keys
// and values to fp16 as the engine stores them, so the attention cases compare like with like.
// The whole-decoder cases (decoder_tiny_*) use PLAN.md's engine bar, 1e-3: over 250 tokens and 3 layers a few dozen
// cached values land on the other side of an fp16 rounding boundary in float32 than in float64 (measured worst
// 1.3e-4); their token ids, expert choices and stop reasons must still be equal.

import * as KN from "../web/decoder-kernels.js";
import { Decoder, loops } from "../web/decoder.js";

// ---- deterministic inputs ---------------------------------------------------------------------------------------
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const randn = (r, n, sc = 1) => Float64Array.from({ length: n }, () => sc * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()));

const F = new Float32Array(1), FU = new Uint32Array(F.buffer);
export function toHalf(x) {   // float32 -> IEEE half bits, round to nearest even, subnormals kept
  F[0] = x;
  const u = FU[0], sgn = (u >>> 16) & 0x8000, exp = (u >>> 23) & 255;
  let man = u & 0x7fffff;
  if (exp === 255) return sgn | 0x7c00 | (man ? 0x200 : 0);
  const e = exp - 127 + 15;
  if (e >= 31) return sgn | 0x7c00;
  if (e <= 0) {
    if (e < -10) return sgn;
    man |= 0x800000;
    const shift = 14 - e;
    let h = man >>> shift;
    const rem = man & ((1 << shift) - 1), half = 1 << (shift - 1);
    if (rem > half || (rem === half && (h & 1))) h++;
    return sgn | h;
  }
  let h = (e << 10) | (man >>> 13);
  const rem = man & 0x1fff;
  if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
  return sgn | h;
}
export function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return e === 0 ? s * m * 2 ** -24 : s * (1 + m / 1024) * 2 ** (e - 15);
}
const h16 = (x) => fromHalf(toHalf(x));
const silu = (x) => x / (1 + Math.exp(-x));

// ---- weights in the pack's formats ------------------------------------------------------------------------------
// w: Float64Array [N, K] -> { fmt, N, K, G, w: Uint8Array, s: Uint8Array | null, deq: Float64Array (what the bytes decode to) }
export function quant(fmt, w, N, K) {
  const deq = new Float64Array(N * K);
  if (fmt === "q4") {
    const ng = K / 32, codes = new Uint8Array(N * K / 2), sc = new Uint16Array(N * ng);
    for (let n = 0; n < N; n++) for (let g = 0; g < ng; g++) {
      const o = n * K + g * 32;
      let amax = 0;
      for (let j = 0; j < 32; j++) amax = Math.max(amax, Math.abs(w[o + j]));
      const hb = toHalf(Math.max(amax / 7, 1e-4)), s = fromHalf(hb);
      sc[n * ng + g] = hb;
      for (let j = 0; j < 32; j++) {
        const c = Math.max(-7, Math.min(7, Math.round(w[o + j] / s)));
        deq[o + j] = c * s;
        codes[(o + j) >> 1] |= (c + 8) << (4 * (j & 1));
      }
    }
    return { fmt, N, K, G: 32, w: codes, s: new Uint8Array(sc.buffer), deq };
  }
  if (fmt === "i8") {
    const codes = new Int8Array(N * K), sc = new Float32Array(N);
    for (let n = 0; n < N; n++) {
      let amax = 0;
      for (let j = 0; j < K; j++) amax = Math.max(amax, Math.abs(w[n * K + j]));
      const s = Math.fround(Math.max(amax / 127, 1e-6));
      sc[n] = s;
      for (let j = 0; j < K; j++) {
        const c = Math.max(-127, Math.min(127, Math.round(w[n * K + j] / s)));
        codes[n * K + j] = c; deq[n * K + j] = c * s;
      }
    }
    return { fmt, N, K, G: 0, w: new Uint8Array(codes.buffer), s: new Uint8Array(sc.buffer), deq };
  }
  if (fmt === "bf16") {
    const bits = new Uint16Array(N * K);
    for (let i = 0; i < N * K; i++) {
      F[0] = w[i];
      const b = ((FU[0] + 0x8000) >>> 16) & 0xffff;
      bits[i] = b; FU[0] = b << 16; deq[i] = F[0];
    }
    return { fmt, N, K, G: 0, w: new Uint8Array(bits.buffer), s: null, deq };
  }
  throw new Error(fmt);
}

// ---- float64 reference pieces -----------------------------------------------------------------------------------
const dotRow = (W, n, K, x, xo = 0) => { let s = 0; const o = n * K; for (let k = 0; k < K; k++) s += W[o + k] * x[xo + k]; return s; };
function rms(x, xo, g, D, eps) {
  let s = 0;
  for (let k = 0; k < D; k++) s += x[xo + k] * x[xo + k];
  const r = 1 / Math.sqrt(s / D + eps), y = new Float64Array(D);
  for (let k = 0; k < D; k++) y[k] = x[xo + k] * r * g[k];
  return y;
}
function softmax(l) {
  let mx = -Infinity;
  for (const v of l) mx = Math.max(mx, v);
  let z = 0;
  const p = Float64Array.from(l, (v) => Math.exp(v - mx));
  for (const v of p) z += v;
  return p.map((v) => v / z);
}
// ids of the k largest, by value descending then id ascending
function topk(p, k) { return Array.from(p.keys()).sort((a, b) => p[b] - p[a] || a - b).slice(0, k); }
// rotate-half RoPE of one head's vector v (length hd) at position pos; cs from KN.ropeRows
function rope(v, vo, hd, cs, pos) {
  const h2 = hd / 2, out = new Float64Array(hd);
  for (let d = 0; d < h2; d++) {
    const c = cs[pos * hd + d], s = cs[pos * hd + h2 + d], a = v[vo + d], b = v[vo + d + h2];
    out[d] = a * c - b * s; out[d + h2] = b * c + a * s;
  }
  return out;
}

// The whole decoder in float64 with a KV cache (k and v rounded to fp16, as the engine caches them).
// M: { cfg, table, head, norm, layers: [{ ln1, ln2, qkv, o, gu, down } | { ..., router, sgu, sdown, xgu, xdown }] }, matrices dequantized.
export class Ref {
  // exact: the cache keeps float64 values (the f32-cache option); otherwise keys and values round through fp16
  constructor(M, maxPos = 4096, exact = false) {
    this.M = M; this.n = 0; this.r16 = exact ? (x) => x : h16;
    this.cs = KN.ropeRows(maxPos, KN.invFreq(M.cfg.theta, M.cfg.hd));
    this.kc = M.layers.map(() => []); this.vc = M.layers.map(() => []);
  }
  // one token's input row -> { hs: [hidden after each layer], probs: [router probabilities per layer or null], sel }
  step(emb) {
    const { H, heads, hd, topk: TK, E, I, IS, I0, eps } = this.M.cfg, pos = this.n++, scale = 1 / Math.sqrt(hd);
    let x = Float64Array.from(emb);
    const hs = [], probs = [], sels = [];
    this.M.layers.forEach((L, li) => {
      const xn = rms(x, 0, L.ln1, H, eps);
      const qkv = new Float64Array(3 * H);
      for (let n = 0; n < 3 * H; n++) qkv[n] = dotRow(L.qkv, n, H, xn);
      const att = new Float64Array(H), ks = new Float64Array(H), vs = new Float64Array(H);
      for (let h = 0; h < heads; h++) {
        const q = rope(qkv, h * hd, hd, this.cs, pos), k = rope(qkv, H + h * hd, hd, this.cs, pos);
        for (let d = 0; d < hd; d++) { ks[h * hd + d] = this.r16(k[d]); vs[h * hd + d] = this.r16(qkv[2 * H + h * hd + d]); }
        const sc = new Float64Array(pos + 1);
        for (let j = 0; j <= pos; j++) {
          const kj = j === pos ? ks : this.kc[li][j];
          let s = 0;
          for (let d = 0; d < hd; d++) s += q[d] * kj[h * hd + d];
          sc[j] = s * scale;
        }
        const p = softmax(sc);
        for (let j = 0; j <= pos; j++) {
          const vj = j === pos ? vs : this.vc[li][j];
          for (let d = 0; d < hd; d++) att[h * hd + d] += p[j] * vj[h * hd + d];
        }
      }
      this.kc[li].push(ks); this.vc[li].push(vs);
      for (let n = 0; n < H; n++) x[n] += dotRow(L.o, n, H, att);
      const xm = rms(x, 0, L.ln2, H, eps);
      if (!L.router) {
        const hh = new Float64Array(I0);
        for (let n = 0; n < I0; n++) hh[n] = silu(dotRow(L.gu, n, H, xm)) * dotRow(L.gu, I0 + n, H, xm);
        for (let n = 0; n < H; n++) x[n] += dotRow(L.down, n, I0, hh);
        probs.push(null); sels.push(null);
      } else {
        const lg = new Float64Array(E);
        for (let e = 0; e < E; e++) lg[e] = dotRow(L.router, e, H, xm);
        const p = softmax(lg), sel = topk(p, TK);
        const add = new Float64Array(H);
        for (const e of sel) {
          const hid = new Float64Array(I);
          for (let n = 0; n < I; n++) hid[n] = silu(dotRow(L.xgu, e * 2 * I + n, H, xm)) * dotRow(L.xgu, e * 2 * I + I + n, H, xm);
          for (let n = 0; n < H; n++) add[n] += p[e] * dotRow(L.xdown, e * H + n, I, hid);
        }
        const hs2 = new Float64Array(IS);
        for (let n = 0; n < IS; n++) hs2[n] = silu(dotRow(L.sgu, n, H, xm)) * dotRow(L.sgu, IS + n, H, xm);
        for (let n = 0; n < H; n++) x[n] += add[n] + dotRow(L.sdown, n, IS, hs2);
        probs.push(p); sels.push(sel);
      }
      hs.push(Float64Array.from(x));
    });
    return { hs, probs, sels };
  }
  logits(x) {
    const { H, V, eps } = this.M.cfg, xn = rms(x, 0, this.M.norm, H, eps), out = new Float64Array(V);
    for (let v = 0; v < V; v++) out[v] = dotRow(this.M.head, v, H, xn);
    return out;
  }
}
const argmax = (a) => { let m = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[m]) m = i; return m; };

// ---- comparison -------------------------------------------------------------------------------------------------
function rel(got, ref) {
  let md = 0, mr = 0;
  if (got.length < ref.length) return Infinity;
  for (let i = 0; i < ref.length; i++) {
    const d = Math.abs(got[i] - ref[i]);
    if (!(d === d)) return Infinity;
    md = Math.max(md, d); mr = Math.max(mr, Math.abs(ref[i]));
  }
  return mr ? md / mr : md;
}
const same = (a, b) => a.length === b.length && Array.prototype.every.call(a, (v, i) => v === b[i]);

// ---- harness ----------------------------------------------------------------------------------------------------
// A bare Decoder gives the cases its step recorder, buffers and readback.
function bench(device) {
  const d = new Decoder(device, { heads: 1, hd: 64, H: 64, eps: 1e-6 }, { maxCtx: 64 });
  d.up = (a, label) => d._data(a instanceof Float64Array ? Float32Array.from(a) : a, label);
  d.mat = (q) => ({ fmt: q.fmt, N: q.N, K: q.K, G: q.G || 32, W: d._data(q.w), S: q.s ? d._data(q.s) : d.zero });
  d.zero = d._buf(16, "zero");
  d.run = async (rec) => { const list = []; rec(list); await d._submit(list); };
  return d;
}
const halves = (u32) => { const h = new Uint16Array(u32.buffer, u32.byteOffset, u32.length * 2); return Float64Array.from(h, fromHalf); };

const CASES = [];
const add = (name, fn) => CASES.push({ name, fn });

// mv: plain, accumulate, offsets, SwiGLU pair
for (const fmt of ["q4", "i8", "bf16"]) for (const [N, K] of [[200, 160], [96, 896]]) add(`mv_${fmt}_${N}x${K}`, async (d, r) => {
  const q = quant(fmt, randn(r, N * K, 0.05), N, K), x = randn(r, K), y0 = randn(r, N);
  const m = d.mat(q), X = d.up(x), Y = d._buf(N * 4), Y2 = d.up(y0);
  await d.run((l) => { d._mv(l, m, X, Y); d._mv(l, m, X, Y2, { acc: true }); });
  const ref = Float64Array.from({ length: N }, (_, n) => dotRow(q.deq, n, K, x));
  return { err: Math.max(rel(await d.read(Y, N), ref), rel(await d.read(Y2, N), ref.map((v, i) => v + y0[i]))) };
});
add("mv_q4_offsets", async (d, r) => {
  const N = 64, K = 160, q = quant("q4", randn(r, N * K, 0.05), N, K), x = randn(r, 8 + K);
  const m = d.mat(q), X = d.up(x), Y = d._buf((N + 5) * 4);
  await d.run((l) => d._step(l, "mv_q4_00", () => KN.mvWGSL("q4"), { a: [N, K / 32, 2, 5] }, [m.W, m.S, X, Y], 2));
  return { err: rel((await d.read(Y, N + 5)).subarray(5), Float64Array.from({ length: N }, (_, n) => dotRow(q.deq, n, K, x, 8))) };
});
for (const fmt of ["q4", "i8", "bf16"]) add(`mv_glu_${fmt}`, async (d, r) => {
  const N = 100, K = 160, q = quant(fmt, randn(r, 2 * N * K, 0.08), 2 * N, K), x = randn(r, K);
  const m = d.mat(q), X = d.up(x), Y = d._buf(N * 4);
  await d.run((l) => d._mv(l, m, X, Y, { glu: true }));
  return { err: rel(await d.read(Y, N), Float64Array.from({ length: N }, (_, n) => silu(dotRow(q.deq, n, K, x)) * dotRow(q.deq, N + n, K, x))) };
});

// mv with a prelude: the RMS norm, or the combine of decode attention's chunks, inside the matvec's workgroups
for (const [fmt, glu] of [["q4", false], ["i8", true], ["bf16", false], ["q4", true]]) add(`mv_norm_${fmt}_${+glu}`, async (d, r) => {
  const N = 100, K = 1280, q = quant(fmt, randn(r, (glu ? 2 : 1) * N * K, 0.05), (glu ? 2 : 1) * N, K), x = randn(r, K, 3), g = randn(r, K).map((v) => 1 + 0.2 * v), y0 = randn(r, N);
  const m = d.mat(q), X = d.up(x), Y = d.up(y0);
  await d.run((l) => d._mv(l, m, X, Y, { glu, acc: !glu, norm: { buf: d.up(g) } }));
  const xn = rms(x, 0, g, K, d.cfg.eps);
  const ref = Float64Array.from({ length: N }, (_, n) => (glu ? silu(dotRow(q.deq, n, K, xn)) * dotRow(q.deq, N + n, K, xn) : y0[n] + dotRow(q.deq, n, K, xn)));
  return { err: rel(await d.read(Y, N), ref) };
});
add("mv_attn_q4", async (d, r) => {   // dattn1's partial sums -> attention output -> o_proj, against the float64 attention
  const heads = 2, hd = 128, H = heads * hd, ctx = 1024, kvw = H / 2, scale = hd ** -0.5, N = 96;
  d.cfg = { heads, hd, H, eps: 1e-6 }; d.maxChunks = 4;
  d.b = { q: d._buf(H * 4), st: d._buf(16), pml: d._buf(heads * 4 * 8), pa: d._buf(heads * 4 * hd * 4) };
  const kf = randn(r, ctx * H).map(h16), vf = randn(r, ctx * H).map(h16), pk = (f) => Uint16Array.from(f, toHalf);
  const q4 = quant("q4", randn(r, N * H, 0.05), N, H), m = d.mat(q4);
  const KC = d.up(pk(kf)), VC = d.up(pk(vf)), b = d.b;
  let err = 0;
  for (const pos of [0, 255, 256, 700]) {
    const q = randn(r, H, 1.5), y0 = randn(r, N), Y = d.up(y0);
    d.dev.queue.writeBuffer(b.q, 0, Float32Array.from(q));
    d.dev.queue.writeBuffer(b.st, 0, new Uint32Array([pos, 0, 0, 0]));
    await d.run((l) => {
      d._step(l, `dattn1_${hd}`, () => KN.dattn1WGSL(hd), { a: [heads, 0, kvw, d.maxChunks], f: [scale] }, [b.st, b.q, KC, VC, b.pml, b.pa], Math.floor(pos / 256) + 1, heads);
      d._mv(l, m, null, Y, { acc: true, attn: true });
    });
    const att = new Float64Array(H);
    for (let h = 0; h < heads; h++) {
      const sc = new Float64Array(pos + 1);
      for (let j = 0; j <= pos; j++) { let s = 0; for (let e = 0; e < hd; e++) s += q[h * hd + e] * kf[j * H + h * hd + e]; sc[j] = s * scale; }
      const p = softmax(sc);
      for (let j = 0; j <= pos; j++) for (let e = 0; e < hd; e++) att[h * hd + e] += p[j] * vf[j * H + h * hd + e];
    }
    err = Math.max(err, rel(await d.read(Y, N), Float64Array.from({ length: N }, (_, n) => y0[n] + dotRow(q4.deq, n, H, att))));
  }
  return { err };
});
for (const [fmt, heads, hd] of [["q4", 2, 128], ["i8", 3, 64]]) add(`mvqkv_norm_${fmt}_${heads}x${hd}`, async (d, r) => {
  const H = heads * hd, K = 160, pos = 5, ctx = 8, kvw = H / 2, goff = ctx * hd + 24;
  const q = quant(fmt, randn(r, 3 * H * K, 0.08), 3 * H, K), x = randn(r, K, 3), g = randn(r, K).map((v) => 1 + 0.2 * v), cs = KN.ropeRows(ctx, KN.invFreq(10000, hd));
  const csg = new Float32Array(goff + K); csg.set(cs); csg.set(g, goff);
  const m = d.mat(q), X = d.up(x), Q = d._buf(H * 4), KC = d._buf(ctx * kvw * 4), VC = d._buf(ctx * kvw * 4), CS = d.up(csg), ST = d.up(new Uint32Array([pos, 0, 0, 0]));
  await d.run((l) => d._step(l, `mvqkv_${fmt}_${hd}_n${K}`, () => KN.mvqkvWGSL(fmt, hd, 32, K), { a: [heads, K / 32, kvw], b: [goff], f: [1e-6] }, [m.W, m.S, X, Q, KC, VC, CS, ST], 3 * heads * (hd / 32)));
  const xn = rms(x, 0, g, K, 1e-6), y = Float64Array.from({ length: 3 * H }, (_, n) => dotRow(q.deq, n, K, xn));
  const qr = new Float64Array(H), kr = new Float64Array(H);
  for (let h = 0; h < heads; h++) { qr.set(rope(y, h * hd, hd, cs, pos), h * hd); kr.set(rope(y, H + h * hd, hd, cs, pos), h * hd); }
  const kc = halves(await d.read(KC, ctx * kvw, 0, Uint32Array)), vc = halves(await d.read(VC, ctx * kvw, 0, Uint32Array));
  const kref = new Float64Array(ctx * H), vref = new Float64Array(ctx * H);
  kref.set(kr, pos * H); vref.set(y.subarray(2 * H), pos * H);
  return { err: rel(await d.read(Q, H), qr), err16: Math.max(rel(kc, kref), rel(vc, vref)) };
});

// mvqkv: fused q|k|v matvec + RoPE + fp16 cache write
for (const [fmt, heads, hd] of [["q4", 2, 128], ["i8", 3, 64], ["bf16", 1, 32]]) add(`mvqkv_${fmt}_${heads}x${hd}`, async (d, r) => {
  const H = heads * hd, K = 160, pos = 5, ctx = 8, kvw = H / 2;
  const q = quant(fmt, randn(r, 3 * H * K, 0.08), 3 * H, K), x = randn(r, K), cs = KN.ropeRows(ctx, KN.invFreq(10000, hd));
  const m = d.mat(q), X = d.up(x), Q = d._buf(H * 4), KC = d._buf(ctx * kvw * 4), VC = d._buf(ctx * kvw * 4), CS = d.up(cs), ST = d.up(new Uint32Array([pos, 0, 0, 0]));
  await d.run((l) => d._step(l, `mvqkv_${fmt}_${hd}`, () => KN.mvqkvWGSL(fmt, hd), { a: [heads, K / 32, kvw] }, [m.W, m.S, X, Q, KC, VC, CS, ST], 3 * heads * (hd / 32)));
  const y = Float64Array.from({ length: 3 * H }, (_, n) => dotRow(q.deq, n, K, x));
  const qr = new Float64Array(H), kr = new Float64Array(H);
  for (let h = 0; h < heads; h++) { qr.set(rope(y, h * hd, hd, cs, pos), h * hd); kr.set(rope(y, H + h * hd, hd, cs, pos), h * hd); }
  const kc = halves(await d.read(KC, ctx * kvw, 0, Uint32Array)), vc = halves(await d.read(VC, ctx * kvw, 0, Uint32Array));
  const kref = new Float64Array(ctx * H), vref = new Float64Array(ctx * H);   // only position `pos` may be written
  kref.set(kr, pos * H); vref.set(y.subarray(2 * H), pos * H);
  return { err: rel(await d.read(Q, H), qr), err16: Math.max(rel(kc, kref), rel(vc, vref)) };
});

// dattn: one query over the fp16 cache, split over chunks of 256 keys
for (const [heads, hd] of [[2, 128], [3, 64]]) add(`dattn_${heads}x${hd}`, async (d, r) => {
  const H = heads * hd, ctx = 1024, kvw = H / 2, maxC = 4, scale = hd ** -0.5;
  const kf = randn(r, ctx * H).map(h16), vf = randn(r, ctx * H).map(h16);
  const pack = (f) => Uint16Array.from(f, toHalf);
  const KC = d.up(pack(kf)), VC = d.up(pack(vf)), Q = d._buf(H * 4), ST = d._buf(16), PML = d._buf(heads * maxC * 8), PA = d._buf(heads * maxC * hd * 4), O = d._buf(H * 4);
  let err = 0;
  for (const pos of [0, 3, 255, 256, 700, 1023]) {
    const q = randn(r, H, 1.5);
    d.dev.queue.writeBuffer(Q, 0, Float32Array.from(q));
    d.dev.queue.writeBuffer(ST, 0, new Uint32Array([pos, 0, 0, 0]));
    await d.run((l) => {
      d._step(l, `dattn1_${hd}`, () => KN.dattn1WGSL(hd), { a: [heads, 0, kvw, maxC], f: [scale] }, [ST, Q, KC, VC, PML, PA], Math.floor(pos / 256) + 1, heads);
      d._step(l, `dattn2_${hd}`, () => KN.dattn2WGSL(hd), { a: [heads, 0, 0, maxC] }, [ST, PML, PA, O], heads);
    });
    const ref = new Float64Array(H);
    for (let h = 0; h < heads; h++) {
      const sc = new Float64Array(pos + 1);
      for (let j = 0; j <= pos; j++) { let s = 0; for (let e = 0; e < hd; e++) s += q[h * hd + e] * kf[j * H + h * hd + e]; sc[j] = s * scale; }
      const p = softmax(sc);
      for (let j = 0; j <= pos; j++) for (let e = 0; e < hd; e++) ref[h * hd + e] += p[j] * vf[j * H + h * hd + e];
    }
    err = Math.max(err, rel(await d.read(O, H), ref));
  }
  return { err };
});

// route (decode): RMS norm + router + softmax + top-k in one workgroup
for (const [H, E, TK] of [[1280, 64, 6], [128, 8, 3], [160, 48, 5]]) add(`route_fused_${H}_${E}_top${TK}`, async (d, r) => {
  const g = randn(r, H).map((v) => 1 + 0.2 * v), R = randn(r, E * H, 0.05), x = randn(r, H, 3);
  const G = d.up(g), RB = d.up(R), X = d.up(x), XN = d._buf(H * 4), SEL = d._buf(2 * TK * 4);
  await d.run((l) => d._step(l, `route_fused_${H}_${E}_${TK}`, () => KN.routeWGSL({ H, E, topk: TK, fused: true }), { f: [1e-6] }, [G, RB, X, XN, SEL], 1));
  const xn = rms(x, 0, g, H, 1e-6), p = softmax(Float64Array.from({ length: E }, (_, e) => dotRow(R, e, H, xn))), want = topk(p, TK);
  const sel = await d.read(SEL, 2 * TK, 0, Uint32Array), w = new Float32Array(sel.buffer, TK * 4, TK);
  return { err: Math.max(rel(await d.read(XN, H), xn), rel(w, want.map((e) => p[e]))), ints: same(sel.subarray(0, TK), want) };
});

// moegu + moedown (decode): the selected experts and the shared expert, straight from the stacks
for (const [fe, fs] of [["q4", "q4"], ["i8", "q4"], ["q4", "bf16"], ["bf16", "i8"]]) add(`moe_decode_${fe}_${fs}`, async (d, r) => {
  const H = 160, E = 5, TK = 3, I = 64, IS = 96, sel = [4, 0, 2], gw = [0.5, 0.3, 0.1];
  const xgu = quant(fe, randn(r, E * 2 * I * H, 0.08), E * 2 * I, H), sgu = quant(fs, randn(r, 2 * IS * H, 0.08), 2 * IS, H);
  const xdn = quant(fe, randn(r, E * H * I, 0.08), E * H, I), sdn = quant(fs, randn(r, H * IS, 0.08), H, IS);
  const xn = randn(r, H), x0 = randn(r, H);
  const selw = new Uint32Array(2 * TK);
  selw.set(sel); new Float32Array(selw.buffer, TK * 4, TK).set(gw);
  const a = d.mat(xgu), b = d.mat(sgu), c = d.mat(xdn), e = d.mat(sdn);
  const SEL = d.up(selw), XN = d.up(xn), HID = d._buf((TK * I + IS) * 4), X = d.up(x0);
  await d.run((l) => {
    d._step(l, `moegu_${fe}_${fs}`, () => KN.moeguWGSL(fe, fs), { a: [I, IS, H / 32, TK] }, [SEL, a.W, a.S, b.W, b.S, XN, HID], Math.ceil(TK * I / 32) + Math.ceil(IS / 32));
    d._step(l, `moedown_${fe}_${fs}_${TK}`, () => KN.moedownWGSL(fe, fs, { topk: TK }), { a: [H, I, IS, TK] }, [SEL, c.W, c.S, e.W, e.S, HID, X], Math.ceil(H / 32));
  });
  const hid = new Float64Array(TK * I + IS), out = Float64Array.from(x0);
  sel.forEach((ex, k) => { for (let n = 0; n < I; n++) hid[k * I + n] = silu(dotRow(xgu.deq, ex * 2 * I + n, H, xn)) * dotRow(xgu.deq, ex * 2 * I + I + n, H, xn); });
  for (let n = 0; n < IS; n++) hid[TK * I + n] = silu(dotRow(sgu.deq, n, H, xn)) * dotRow(sgu.deq, IS + n, H, xn);
  for (let n = 0; n < H; n++) {
    sel.forEach((ex, k) => { out[n] += Math.fround(gw[k]) * dotRow(xdn.deq, ex * H + n, I, hid, k * I); });
    out[n] += dotRow(sdn.deq, n, IS, hid, TK * I);
  }
  return { err: Math.max(rel(await d.read(HID, TK * I + IS), hid), rel(await d.read(X, H), out)) };
});

// sample: greedy with ties, exact top-k, the seeded draw, the state update and the next embedding row
for (const fmt of ["q4", "i8", "bf16"]) add(`sample_${fmt}`, async (d, r) => {
  const V = 1000, H = 64, cap = 64, tq = quant(fmt, randn(r, V * H, 0.1), V, H), t = d.mat(tq);
  const lg = Float32Array.from(randn(r, V, 2));
  lg[900] = lg[17] = 9; lg[400] = lg[401] = lg[5] = 3.25;             // ties: the lower id wins
  const L = d.up(lg), ST = d._buf(32), OUT = d._buf(cap * 4), X = d._buf(H * 4);
  let ints = true, err = 0, draws = 0;
  const one = async (k, temp, seed, n) => {
    d.dev.queue.writeBuffer(ST, 0, new Uint32Array([10, 0, n, 0]));
    await d.run((l) => d._step(l, `sample_${fmt}`, () => KN.sampleWGSL(fmt), { a: [V, k, seed, cap], b: [H], f: [1 / temp] }, [L, ST, OUT, t.W, t.S, X], 1));
    const st = await d.read(ST, 3, 0, Uint32Array), tok = (await d.read(OUT, cap, 0, Uint32Array))[n];
    const order = topk(lg, k), pr = order.map((i) => Math.exp((lg[i] - lg[order[0]]) / temp)), tot = pr.reduce((a, b) => a + b, 0);
    const goal = KN.rnd01(seed, n) * tot;
    let want = order[k - 1], cum = 0, margin = Infinity;
    for (let i = 0; i < k; i++) { cum += pr[i]; margin = Math.min(margin, Math.abs(cum - goal) / tot); }
    cum = 0;
    for (let i = 0; i < k; i++) { cum += pr[i]; if (cum > goal) { want = order[i]; break; } }
    if (k === 1) want = order[0];
    if (k > 1 && margin < 1e-5) return;                              // a draw on a float32 boundary proves nothing
    draws++;
    ints = ints && tok === want && st[0] === 11 && st[1] === want && st[2] === n + 1;
    err = Math.max(err, rel(await d.read(X, H), tq.deq.subarray(want * H, (want + 1) * H)));
  };
  await one(1, 1, 0, 3);
  for (let i = 0; i < 6; i++) await one(40, 0.7, 1234 + i, i);
  for (let i = 0; i < 3; i++) await one(256, 1.3, 77, 20 + i);
  await one(5, 0.2, 9, 0);
  return { err, ints: ints && draws >= 8 };
});
add("sample_spread", async (d, r) => {   // the draw follows the top-k distribution: 4,000 draws over k = 4
  const V = 300, H = 32, k = 4, temp = 1, n = 4000, tq = quant("q4", randn(r, V * H, 0.1), V, H), t = d.mat(tq);
  const lg = new Float32Array(V).fill(-5);
  [[7, 2], [130, 1.5], [299, 1], [64, 0]].forEach(([i, v]) => { lg[i] = v; });
  const L = d.up(lg), ST = d.up(new Uint32Array(8)), OUT = d._buf(n * 4), X = d._buf(H * 4);
  await d.run((l) => { for (let i = 0; i < n; i++) d._step(l, "sample_q4", () => KN.sampleWGSL("q4"), { a: [V, k, 99, n], b: [H], f: [1 / temp] }, [L, ST, OUT, t.W, t.S, X], 1); });
  const out = await d.read(OUT, n, 0, Uint32Array), p = softmax([2, 1.5, 1, 0]), ids = [7, 130, 299, 64];
  const freq = ids.map((id) => out.filter((v) => v === id).length / n);
  const replay = Array.from({ length: n }, (_, i) => { const g = KN.rnd01(99, i); let c = 0; for (let j = 0; j < k; j++) { c += p[j]; if (c > g) return ids[j]; } return ids[k - 1]; });
  let agree = 0;
  for (let i = 0; i < n; i++) if (replay[i] === out[i]) agree++;
  const dev = Math.max(...freq.map((f, i) => Math.abs(f - p[i])));   // about 0.008 expected at 4,000 draws
  return { err: 0, ints: dev < 0.03 && agree >= n - 2 && out.every((v) => ids.includes(v)), notes: { maxDeviation: +dev.toFixed(4), replayed: `${agree}/${n}` } };
});

// prefill: embed, norm, tiled matmuls
for (const fmt of ["q4", "i8", "bf16"]) add(`embed_${fmt}`, async (d, r) => {
  const V = 300, H = 160, T = 7, tq = quant(fmt, randn(r, V * H, 0.1), V, H), t = d.mat(tq), img = randn(r, 3 * H);
  const map = new Uint32Array([9, 9, 299, 0x80000002, 0x80000000, 0, 123, 45, 0x80000001]);
  const MAP = d.up(map), IMG = d.up(img), Y = d._buf(T * H * 4);
  await d.run((l) => d._step(l, `embed_${fmt}`, () => KN.embedWGSL(fmt), { a: [T, H, 2] }, [MAP, IMG, t.W, t.S, Y], Math.ceil(T * H / 256)));
  const ref = new Float64Array(T * H);
  for (let i = 0; i < T; i++) { const id = map[2 + i]; ref.set(id & 0x80000000 ? img.subarray((id & 0x7fffffff) * H, ((id & 0x7fffffff) + 1) * H) : tq.deq.subarray(id * H, (id + 1) * H), i * H); }
  return { err: rel(await d.read(Y, T * H), ref) };
});
add("norm", async (d, r) => {
  const D = 1280, rows = 5, x = randn(r, (rows + 2) * D, 4), g = randn(r, D);
  const G = d.up(g), X = d.up(x), Y = d._buf(rows * D * 4);
  await d.run((l) => d._step(l, "norm", () => KN.NORM, { a: [D, rows], b: [2, 0], f: [1e-6] }, [G, X, Y], rows));
  const ref = new Float64Array(rows * D);
  for (let i = 0; i < rows; i++) ref.set(rms(x, (i + 2) * D, g, D, 1e-6), i * D);
  return { err: rel(await d.read(Y, rows * D), ref) };
});
for (const fmt of ["q4", "i8", "bf16"]) add(`mm_${fmt}`, async (d, r) => {
  const T = 150, K = 160, N = 200, q = quant(fmt, randn(r, N * K, 0.05), N, K), x = randn(r, T * K), y0 = randn(r, T * N);
  const m = d.mat(q), X = d.up(x), Y = d._buf(T * N * 4), Y2 = d.up(y0);
  await d.run((l) => { d._mm(l, m, X, Y, T); d._mm(l, m, X, Y2, T, { acc: true }); });
  const ref = new Float64Array(T * N);
  for (let t = 0; t < T; t++) for (let n = 0; n < N; n++) ref[t * N + n] = dotRow(q.deq, n, K, x, t * K);
  return { err: Math.max(rel(await d.read(Y, T * N), ref), rel(await d.read(Y2, T * N), ref.map((v, i) => v + y0[i]))) };
});
for (const fmt of ["q4", "i8", "bf16"]) add(`mm_glu_${fmt}`, async (d, r) => {
  const T = 70, K = 160, N = 96, q = quant(fmt, randn(r, 2 * N * K, 0.08), 2 * N, K), x = randn(r, T * K);
  const m = d.mat(q), X = d.up(x), Y = d._buf(T * N * 4);
  await d.run((l) => d._mm(l, m, X, Y, T, { glu: true }));
  const ref = new Float64Array(T * N);
  for (let t = 0; t < T; t++) for (let n = 0; n < N; n++) ref[t * N + n] = silu(dotRow(q.deq, n, K, x, t * K)) * dotRow(q.deq, N + n, K, x, t * K);
  return { err: rel(await d.read(Y, T * N), ref) };
});

// prefill MoE block: route, plan (lists and tiles), grouped gate|up, grouped down, combine
for (const [fmt, T, E, TK] of [["q4", 150, 8, 3], ["i8", 40, 64, 6], ["bf16", 200, 4, 2]]) add(`moe_prefill_${fmt}_T${T}_E${E}`, async (d, r) => {
  const H = 128, I = 64, C = up64(T) + 64;
  const R = randn(r, E * H, 0.3), xn = randn(r, T * H), x0 = randn(r, T * H);
  const xgu = quant(fmt, randn(r, E * 2 * I * H, 0.08), E * 2 * I, H), xdn = quant(fmt, randn(r, E * H * I, 0.08), E * H, I);
  const a = d.mat(xgu), b = d.mat(xdn);
  const maxTiles = Math.min(E * Math.ceil(T / 64), Math.floor(TK * T / 64) + E);
  const RB = d.up(R), XN = d.up(xn), X = d.up(x0), SEL = d._buf(T * 2 * TK * 4), PROB = d._buf(T * E * 4), LIST = d._buf(E * C * 4),
    TILES = d._buf((1 + maxTiles) * 16), HID = d._buf(T * TK * I * 4), OD = d._buf(T * TK * H * 4);
  const g = { list: LIST, tiles: TILES, cap: C, maxTiles };
  await d.run((l) => {
    d._step(l, `route_${H}_${E}_${TK}`, () => KN.routeWGSL({ H, E, topk: TK, fused: false }), { a: [T] }, [RB, XN, SEL, PROB], T);
    d._step(l, `plan_${E}_${TK}`, () => KN.planWGSL({ E, topk: TK }), { a: [T, C] }, [SEL, LIST, TILES], 1);
    d._mm(l, a, XN, HID, T, { glu: true, group: { ...g, N: I, rpe: 2 * I, xdiv: TK } });
    d._mm(l, b, HID, OD, T, { group: { ...g, N: H, rpe: H, xdiv: 1 } });
    d._step(l, `combine_${TK}`, () => KN.combineWGSL(TK), { a: [T, H] }, [SEL, OD, X], Math.ceil(T * H / 256));
  });
  const probs = new Float64Array(T * E), out = Float64Array.from(x0), wantSel = [], wantW = [];
  for (let t = 0; t < T; t++) {
    const p = softmax(Float64Array.from({ length: E }, (_, e) => dotRow(R, e, H, xn, t * H))), sel = topk(p, TK);
    probs.set(p, t * E); wantSel.push(...sel); wantW.push(...sel.map((e) => p[e]));
    for (const e of sel) {
      const hid = new Float64Array(I);
      for (let n = 0; n < I; n++) hid[n] = silu(dotRow(xgu.deq, e * 2 * I + n, H, xn, t * H)) * dotRow(xgu.deq, e * 2 * I + I + n, H, xn, t * H);
      for (let n = 0; n < H; n++) out[t * H + n] += p[e] * dotRow(xdn.deq, e * H + n, I, hid);
    }
  }
  const sel = await d.read(SEL, T * 2 * TK, 0, Uint32Array), gotSel = [], gotW = [];
  for (let t = 0; t < T; t++) { gotSel.push(...sel.subarray(t * 2 * TK, t * 2 * TK + TK)); gotW.push(...new Float32Array(sel.buffer, (t * 2 * TK + TK) * 4, TK)); }
  // the plan: each expert's list is its slots in token order; the tiles cover every list in steps of 64
  const list = await d.read(LIST, E * C, 0, Uint32Array), tiles = await d.read(TILES, (1 + maxTiles) * 4, 0, Uint32Array);
  let ok = same(gotSel, wantSel), nt = 0;
  for (let e = 0; e < E; e++) {
    const slots = [];
    wantSel.forEach((x, s) => { if (x === e) slots.push(s); });
    ok = ok && same(list.subarray(e * C, e * C + slots.length), slots);
    for (let r0 = 0; r0 < slots.length; r0 += 64) { nt++; ok = ok && same(tiles.subarray(nt * 4, nt * 4 + 3), [e, r0, slots.length]); }
  }
  ok = ok && tiles[0] === nt && nt <= maxTiles;
  return { err: Math.max(rel(await d.read(PROB, T * E), probs), rel(gotW, wantW), rel(await d.read(X, T * H), out)), ints: ok };
});
function up64(n) { return Math.ceil(n / 64) * 64; }

// prefill attention: RoPE + fp16 cache write, then causal flash attention; the second chunk sees the first's keys
for (const [heads, hd] of [[2, 128], [3, 64]]) add(`ropekv_attn_${heads}x${hd}`, async (d, r) => {
  const H = heads * hd, chunks = [70, 50, 9], ctx = 129, kvw = H / 2, scale = hd ** -0.5, cs = KN.ropeRows(ctx, KN.invFreq(10000, hd));
  const KC = d._buf(ctx * kvw * 4), VC = d._buf(ctx * kvw * 4), CS = d.up(cs), kc = [], vc = [];
  let err = 0, c0 = 0;
  for (const T of chunks) {
    const qkv = randn(r, T * 3 * H), QKV = d.up(qkv), O = d._buf(T * H * 4);
    await d.run((l) => {
      d._step(l, `ropekv_${hd}`, () => KN.ropekvWGSL(hd), { a: [T, heads], b: [c0, kvw] }, [QKV, KC, VC, CS], Math.ceil(T * 3 * heads * (hd / 4) / 64));
      d._step(l, `attn_${hd}`, () => KN.attnWGSL(hd), { a: [T, 3 * H, heads, kvw], b: [c0], f: [scale] }, [QKV, KC, VC, O], Math.ceil(T / 64), heads);
    });
    const ref = new Float64Array(T * H), qs = [];
    for (let t = 0; t < T; t++) {
      const q = new Float64Array(H), k = new Float64Array(H), v = new Float64Array(H);
      for (let h = 0; h < heads; h++) {
        q.set(rope(qkv, t * 3 * H + h * hd, hd, cs, c0 + t), h * hd);
        k.set(rope(qkv, t * 3 * H + H + h * hd, hd, cs, c0 + t).map(h16), h * hd);
        for (let e = 0; e < hd; e++) v[h * hd + e] = h16(qkv[t * 3 * H + 2 * H + h * hd + e]);
      }
      qs.push(q); kc.push(k); vc.push(v);
    }
    for (let t = 0; t < T; t++) for (let h = 0; h < heads; h++) {
      const n = c0 + t + 1, sc = new Float64Array(n);
      for (let j = 0; j < n; j++) { let s = 0; for (let e = 0; e < hd; e++) s += qs[t][h * hd + e] * kc[j][h * hd + e]; sc[j] = s * scale; }
      const p = softmax(sc);
      for (let j = 0; j < n; j++) for (let e = 0; e < hd; e++) ref[t * H + h * hd + e] += p[j] * vc[j][h * hd + e];
    }
    err = Math.max(err, rel(await d.read(O, T * H), ref));
    const got = await d.read(QKV, T * 3 * H);
    for (let t = 0; t < T; t++) err = Math.max(err, rel(got.subarray(t * 3 * H, t * 3 * H + H), qs[t]));
    c0 += T;
  }
  const gk = halves(await d.read(KC, c0 * kvw, 0, Uint32Array)), gv = halves(await d.read(VC, c0 * kvw, 0, Uint32Array));
  let err16 = 0;
  for (let j = 0; j < c0; j++) err16 = Math.max(err16, rel(gk.subarray(j * H, (j + 1) * H), kc[j]), rel(gv.subarray(j * H, (j + 1) * H), vc[j]));
  return { err, err16 };
});

// ---- the whole decoder on a tiny random model -------------------------------------------------------------------
// Same structure as the real one (dense layer 0, MoE layers after it, untied head), small enough for float64 JS.
export function tinyModel(seed, { fmt = "q4", mixed = false } = {}) {
  const r = rng(seed);
  const cfg = { H: 128, heads: 2, hd: 64, layers: 3, dense: 1, I0: 160, E: 8, topk: 3, I: 64, IS: 96, V: 320, eps: 1e-6, theta: 10000, maxPos: 4096, eos: 1, bos: 0 };
  const { H, V, E, I, IS, I0 } = cfg, tensors = {}, M = { cfg, layers: [] };
  let off = 0;
  const desc = (data, dtype) => { const d = { offset: off, length: data.byteLength, dtype, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) }; off += data.byteLength; return d; };
  const mat = (name, N, K, sc, f = fmt) => {
    const q = quant(f, randn(r, N * K, sc), N, K);
    tensors[name] = { fmt: q.fmt, N, K, G: q.G || undefined, w: desc(q.w, "uint8"), s: q.s ? desc(q.s, "x") : undefined };
    return q.deq;
  };
  const vec = (name, a) => { const f = Float32Array.from(a); tensors[name] = desc(f, "float32"); return Float64Array.from(f); };
  const alt = (i) => (mixed ? ["q4", "i8", "bf16"][i % 3] : fmt);
  M.table = mat("model.embed_tokens", V, H, 1, alt(0));
  for (let i = 0; i < cfg.layers; i++) {
    const p = `model.layers.${i}.`, L = {};
    L.ln1 = vec(p + "input_layernorm.weight", randn(r, H).map((v) => 1 + 0.1 * v));
    L.qkv = mat(p + "self_attn.qkv_proj", 3 * H, H, 0.12, alt(i));
    L.o = mat(p + "self_attn.o_proj", H, H, 0.1, alt(i + 1));
    L.ln2 = vec(p + "post_attention_layernorm.weight", randn(r, H).map((v) => 1 + 0.1 * v));
    if (i < cfg.dense) {
      L.gu = mat(p + "mlp.gate_up_proj", 2 * I0, H, 0.1, alt(i + 2));
      L.down = mat(p + "mlp.down_proj", H, I0, 0.1, alt(i));
    } else {
      L.router = vec(p + "mlp.gate.weight", randn(r, E * H, 0.15));
      L.sgu = mat(p + "mlp.shared_experts.gate_up_proj", 2 * IS, H, 0.1, alt(i + 1));
      L.sdown = mat(p + "mlp.shared_experts.down_proj", H, IS, 0.1, alt(i + 2));
      L.xgu = mat(p + "mlp.experts.gate_up_proj", E * 2 * I, H, 0.15, alt(i));
      L.xdown = mat(p + "mlp.experts.down_proj", E * H, I, 0.15, alt(i + 1));
    }
    M.layers.push(L);
  }
  M.norm = vec("model.norm.weight", randn(r, H).map((v) => 1 + 0.1 * v));
  M.head = mat("lm_head", V, H, 0.3, alt(1));
  const manifest = { config: { vocab: V, decoder: { layers: cfg.layers, hidden: H, heads: cfg.heads, head_dim: cfg.hd, dense_layers: cfg.dense, dense_ffn: I0,
    experts: E, top_k: cfg.topk, expert_ffn: I, shared_ffn: IS, max_pos: cfg.maxPos, rms_eps: cfg.eps, rope_theta: cfg.theta, rope_scaling: null,
    scoring: "softmax", norm_topk_prob: false, routed_scaling: 1, act: "silu" } }, bos: 0, eos: 1 };
  const pack = { manifest, record: (n) => { if (!tensors[n]) throw new Error("no record " + n); return tensors[n]; }, bytes: async (d) => (typeof d === "string" ? tensors[d] : d).data };
  return { cfg, M, pack };
}

for (const [label, o] of [["q4", {}], ["mixed", { mixed: true }], ["kv32", { kv32: true }]]) add(`decoder_tiny_${label}`, async (d0, r, device, log) => {
  const { cfg, M, pack } = tinyModel(label === "q4" ? 11 : 12, o), { H, V, E } = cfg;
  const P = 250, nImg = 73, imageStart = 1, gen = 40;
  const ids = Array.from({ length: P }, (_, i) => (i === 0 ? 0 : 2 + Math.floor(r() * (V - 2))));
  const img = Float32Array.from(randn(r, nImg * H));
  // reference: prefill, then greedy steps (token 1 is the end token and is never produced here: its logit is not special)
  const ref = new Ref(M, 4096, !!o.kv32), hs = [[], [], []], probs = [];
  let last = null;
  for (let t = 0; t < P; t++) {
    const emb = t >= imageStart && t < imageStart + nImg ? img.subarray((t - imageStart) * H, (t - imageStart + 1) * H) : M.table.subarray(ids[t] * H, (ids[t] + 1) * H);
    last = ref.step(emb);
    last.hs.forEach((h, li) => hs[li].push(...h));
    probs.push(...last.probs[1]);
  }
  const logits0 = ref.logits(last.hs[2]);
  const want = [];
  let lg = logits0, margin = Infinity;
  for (let i = 0; i < gen; i++) {
    const tok = argmax(lg), sorted = Float64Array.from(lg).sort();
    margin = Math.min(margin, sorted[V - 1] - sorted[V - 2]);
    want.push(tok);
    if (tok === cfg.eos) break;
    lg = ref.logits(ref.step(M.table.subarray(tok * H, (tok + 1) * H)).hs[2]);
  }
  const dec = await Decoder.create(device, pack, { maxCtx: 512, kvF32: !!o.kv32 });   // kv32: the f32 KV cache option
  const res = { err: 0, ints: true, notes: {} };
  try {
    const seen = {};
    const probe = async (name, info) => { if (["prompt_embeds", "dec_h0", "dec_h1", "dec_h2", "router1", "logits_last"].includes(name)) (seen[name] || (seen[name] = [])).push(...await info.read()); };
    // one chunk, greedy, with the probes
    const a = await dec.generate(ids, imageStart, img, { maxTokens: gen, probe, batch: 8 });
    const errs = { dec_h0: rel(seen.dec_h0, hs[0]), dec_h1: rel(seen.dec_h1, hs[1]), dec_h2: rel(seen.dec_h2, hs[2]), router1: rel(seen.router1, probs), logits_last: rel(seen.logits_last, logits0) };
    res.err = Math.max(...Object.values(errs));
    const wantIds = want.filter((t) => t !== cfg.eos);
    res.notes = { ...errs, ids: `${a.ids.length}/${wantIds.length}`, stopped: a.stopped, dispatches: dec.dispatchesPerStep, shaders: dec.shaderCount, refMargin: +margin.toExponential(2) };
    res.ints = same(a.ids, wantIds) && a.stopped === (want[want.length - 1] === cfg.eos ? "eos" : "max");
    // four prefill chunks, a KV cache that starts at 256 positions and has to grow, image rows from a GPU buffer,
    // other batch sizes: the same ids
    dec.releaseCache();
    const b = await dec.generate(ids, imageStart, d0.up(img), { maxTokens: gen, chunk: 64, kvAhead: 3, batch: 5, imageRows: nImg });
    res.notes.grew = dec.kvCap;
    const c = await dec.generate(ids, imageStart, img, { maxTokens: gen, batch: 1, layersPerSubmit: 1 });
    res.ints = res.ints && same(b.ids, a.ids) && same(c.ids, a.ids);
    // sampling: a seed reproduces its ids whatever the batching; another seed differs; ids stay in the vocabulary
    const s1 = await dec.generate(ids, imageStart, img, { maxTokens: 24, temperature: 0.9, topK: 20, seed: 5, batch: 16 });
    const s2 = await dec.generate(ids, imageStart, img, { maxTokens: 24, temperature: 0.9, topK: 20, seed: 5, batch: 3 });
    const s3 = await dec.generate(ids, imageStart, img, { maxTokens: 24, temperature: 0.9, topK: 20, seed: 6 });
    res.ints = res.ints && same(s1.ids, s2.ids) && !same(s1.ids, s3.ids) && !same(s1.ids, a.ids.subarray(0, s1.ids.length)) && s1.ids.every((t) => t >= 0 && t < V);
    // replay the sampled run on the reference: each token must be the reference's draw from its own top-k
    const ref2 = new Ref(M, 4096, !!o.kv32);
    let l2 = null, replay = true;
    for (let t = 0; t < P; t++) l2 = ref2.step(t >= imageStart && t < imageStart + nImg ? img.subarray((t - imageStart) * H, (t - imageStart + 1) * H) : M.table.subarray(ids[t] * H, (ids[t] + 1) * H));
    let lr = ref2.logits(l2.hs[2]);
    for (let i = 0; i < s1.ids.length; i++) {
      const order = topk(lr, 20), pr = order.map((j) => Math.exp((lr[j] - lr[order[0]]) / 0.9)), tot = pr.reduce((x, y) => x + y, 0), goal = KN.rnd01(5, i) * tot;
      let cum = 0, pick = order[19], near = false;
      for (let j = 0; j < 20; j++) { cum += pr[j]; if (Math.abs(cum - goal) / tot < 2e-3) near = true; }
      cum = 0;
      for (let j = 0; j < 20; j++) { cum += pr[j]; if (cum > goal) { pick = order[j]; break; } }
      if (!near && pick !== s1.ids[i]) replay = false;
      lr = ref2.logits(ref2.step(M.table.subarray(s1.ids[i] * H, (s1.ids[i] + 1) * H)).hs[2]);
    }
    res.ints = res.ints && replay;
    // an aborted run stops with "abort"; maxTokens 1 returns the prefill's token alone
    const ac = new AbortController();
    const ab = await dec.generate(ids, imageStart, img, { maxTokens: 200, batch: 4, signal: ac.signal, onTokens: (fresh, all) => { if (all.length >= 9) ac.abort(); } });
    const one = await dec.generate(ids, imageStart, img, { maxTokens: 1 });
    res.ints = res.ints && ab.stopped === "abort" && ab.ids.length >= 9 && ab.ids.length < 40 && same(ab.ids.subarray(0, 9), a.ids.subarray(0, 9)) && same(one.ids, a.ids.subarray(0, 1)) && one.stopped === "max";
    res.notes.sample = Array.from(s1.ids.slice(0, 6)).join(" ");
  } finally { dec.destroy(); }
  return res;
});
add("decoder_tiny_eos", async (d0, r, device) => {   // the end token stops the run and is not returned
  const { pack } = tinyModel(21);
  const ids = [0, 5, 9, 200, 31, 77, 150, 2, 64];
  const dec = await Decoder.create(device, pack, { maxCtx: 256 });
  try {
    dec.cfg.eos = 0xffffffff;                      // no end token: 60 tokens come out
    const free = await dec.generate(ids, 0, null, { maxTokens: 60, batch: 7 });
    // make token free.ids[k] the end token by declaring it so: the run must stop right before its first occurrence
    const k = 13, eos = free.ids[k], firstAt = Array.from(free.ids).indexOf(eos);
    dec.cfg.eos = eos;
    const cut = await dec.generate(ids, 0, null, { maxTokens: 60, batch: 7 });
    const seen = [];
    const cut2 = await dec.generate(ids, 0, null, { maxTokens: 60, batch: 16, onTokens: (fresh) => seen.push(...fresh) });
    return { err: 0, ints: free.stopped === "max" && free.ids.length === 60 && cut.stopped === "eos" && same(cut.ids, free.ids.subarray(0, firstAt)) && same(cut2.ids, cut.ids) && same(seen, cut.ids),
      notes: { firstAt, loops: loops(Array(500).fill(7)) && !loops(Array.from(free.ids)) } };
  } finally { dec.destroy(); }
});

// ---- runner -----------------------------------------------------------------------------------------------------
export async function runOps(device, { only = "", log = () => {} } = {}) {
  const out = [];
  for (const c of CASES) {
    if (only && !c.name.includes(only)) continue;
    const d = bench(device), t0 = performance.now();
    let res;
    try { res = await c.fn(d, rng(1 + out.length * 7919), device, log); } catch (e) { res = { err: Infinity, error: String(e && e.stack || e) }; }
    d.destroy();
    const tol = c.name.startsWith("decoder_") ? 1e-3 : 1e-4, tol16 = 1.5e-3;
    const pass = res.err <= tol && (res.err16 === undefined || res.err16 <= tol16) && res.ints !== false && !res.error;
    const row = { name: c.name, pass, err: res.err, ...(res.err16 !== undefined ? { err16: res.err16 } : {}), ...(res.ints !== undefined ? { ints: res.ints } : {}),
      ...(res.notes ? { notes: res.notes } : {}), ...(res.error ? { error: res.error } : {}), ms: Math.round(performance.now() - t0) };
    out.push(row);
    log(`${pass ? "ok  " : "FAIL"} ${c.name}  err ${Number(res.err).toExponential(2)}${res.err16 !== undefined ? `  fp16 ${res.err16.toExponential(2)}` : ""}${res.ints !== undefined ? `  ints ${res.ints}` : ""}${res.notes ? "  " + JSON.stringify(res.notes) : ""}${res.error ? "\n" + res.error : ""}`);
  }
  return out;
}

// ---- node: serve the experiment directory and run a page function in headless Chromium on SwiftShader -------------
export async function serve(root) {
  const http = await import("node:http"), fs = await import("node:fs"), path = await import("node:path");
  const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".html": "text/html" };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (u === "/") { res.writeHead(200, { "content-type": "text/html" }); return res.end("<!doctype html><title>decoder</title>"); }
    const f = path.join(root, u);
    if (!f.startsWith(root + path.sep)) { res.writeHead(403); return res.end(); }
    fs.stat(f, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream", "content-length": st.size, "cache-control": "no-store" });
      fs.createReadStream(f).pipe(res);
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
}
export async function launch() {
  const { createRequire } = await import("node:module");
  const { chromium } = createRequire(import.meta.url)("playwright");
  return chromium.launch({ args: ["--no-sandbox", "--enable-unsafe-webgpu", "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan"] });
}
// Run every case whose name contains `only`; prints one line per case and returns { device, results }.
export async function runOpsHeadless(root, only = "") {
  const { server, url } = await serve(root), browser = await launch();
  try {
    const page = await browser.newPage();
    page.on("console", (m) => console.log(m.text()));
    page.on("pageerror", (e) => console.log("page error: " + e.message));
    await page.goto(url + "/");
    return await page.evaluate(async (only) => {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) return { error: "no WebGPU adapter" };
      const device = await adapter.requestDevice();
      device.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
      const { runOps } = await import("/test/decoder_ops.mjs");
      const info = adapter.info ?? {};
      return { device: `${info.vendor} ${info.architecture} ${info.description}`.trim(), results: await runOps(device, { only, log: (m) => console.log(m) }) };
    }, only);
  } finally { await browser.close(); server.close(); }
}

if (typeof process !== "undefined" && process.versions?.node && process.argv[1] && import.meta.url === (await import("node:url")).pathToFileURL(process.argv[1]).href) {
  const path = await import("node:path"), { fileURLToPath } = await import("node:url");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const out = await runOpsHeadless(root, process.argv[2] ?? "");
  if (out.error) { console.error(out.error); process.exit(2); }
  const bad = out.results.filter((r) => !r.pass);
  console.log(`${out.results.length - bad.length}/${out.results.length} decoder cases pass on ${out.device}`);
  process.exit(bad.length || !out.results.length ? 1 : 0);
}
