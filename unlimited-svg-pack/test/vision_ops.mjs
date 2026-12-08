// Parity cases for the vision encoder's kernels (web/vision-kernels.js): each runs a kernel on seeded random
// inputs and compares it with a float64 reference written the plain way (SAM's windows, score matrices and
// relative-position bias materialized; convolutions as loops). The two host-side interpolations are compared
// with PyTorch 2.6 values (TORCH below, from F.interpolate on formula inputs this file rebuilds).
//
//   const results = await runVisionOps(device, { only: "", log });    // [{ name, err, pass }]
//
// Runs in a page with WebGPU (test/vision.html?ops=1, driven by `node test/check_vision.mjs --ops`).
// A case passes at max |gpu - ref| <= 1e-4 max |ref|, _lib/wgsl's bar.

import { Runner, mm, norm, attention, relbias, windowAttention, grid, resizeTaps, resizeLinear, relPosTable,
  PATCHIFY, RESAMPLE, UNFOLD3, CLSROWS, CAT2, IMGROWS, HD, WIN } from "../web/vision-kernels.js";

const TOL = 1e-4;

// PyTorch 2.6: [src, dst, [[y, x, value]...]] of F.interpolate(t[None, None], (dst, dst), mode="bicubic",
// antialias=True, align_corners=False) for t[y, x] = sin(0.37 y + 1.3 x^2 / src + 0.5), and [src, dst,
// [[i, value]...]] of F.interpolate(v[None, None], dst, mode="linear") for v[i] = cos(0.11 i^1.5 + 0.2).
const TORCH = {"bicubic_aa":[[64,128,[[0,0,0.45268568],[3,1,0.82143277],[12,48,0.99095368],[21,95,-0.6049335],[30,14,0.56575048],[46,126,0.62911797],[55,45,0.96853608],[64,92,-0.89433926],[80,76,0.22720447],[89,123,-0.75934267],[98,42,0.82586592],[114,26,-0.32343435]]],[64,32,[[0,0,0.65011215],[0,31,-0.15105417],[2,10,-0.88297296],[4,24,0.19843228],[8,20,0.34554276],[12,16,-0.24777952],[14,30,-0.01306492],[16,12,-0.32844934],[18,26,0.10031302],[21,31,0.16236813],[25,27,-0.083793379],[28,0,0.5445208]]],[64,4,[[0,0,-0.0078447778],[1,3,-0.00019783826],[3,1,0.0024421162]]],[64,100,[[0,0,0.45828456],[2,10,0.99209797],[7,65,-0.61168766],[17,75,0.65350038],[22,30,0.41134322],[31,49,0.69161367],[40,68,-0.64955848],[45,23,0.31486842],[55,33,-0.36914563],[64,52,0.11499386],[74,62,-0.49931815],[83,81,-0.61057955]]],[64,36,[[0,0,0.61232996],[0,35,-0.23347645],[2,6,-0.96097952],[16,8,0.18033913],[18,34,-0.036992148],[20,24,0.45996767],[22,14,0.15255141],[24,4,-0.95355898],[26,30,0.19233176],[28,20,0.66141927],[30,10,0.89553976],[32,0,0.29452044]]],[16,8,[[0,0,0.67980814],[0,7,-0.17163046],[2,2,-0.62634426],[4,0,-0.52006394],[6,6,-0.19114432],[7,7,-0.17209703]]],[16,32,[[0,0,0.44798762],[0,31,-0.053151924],[2,10,0.50438625],[4,24,-0.040612511],[8,20,-0.26058257],[12,16,0.93991953],[14,30,0.56324649],[16,12,-0.20446515],[18,26,-0.86175382],[21,31,-0.68426454],[25,27,0.20245673],[28,0,-0.64582837]]],[16,5,[[0,0,0.91644812],[0,4,-0.0059277564],[2,0,-0.3385894],[4,2,-0.13072121]]],[16,9,[[0,0,0.63008809],[0,8,-0.25887439],[2,6,-0.29881406],[4,5,-0.50566787],[6,4,0.16552837],[8,3,0.66007346]]],[16,1,[[0,0,-0.02284045]]],[64,64,[[0,0,0.47942555],[0,63,-0.53211486],[4,56,0.28925237],[12,48,0.99536878],[16,12,0.079693362],[21,31,0.46534237],[29,23,0.015835414],[33,51,0.41744629],[38,6,0.40475717],[46,62,0.9764775],[50,26,0.9675439],[55,45,-0.75064683]]]],"linear":[[127,255,[[0,0.9800666],[14,-0.51383269],[28,0.8421964],[42,-0.41132432],[56,-0.80972987],[70,-0.72601783],[87,0.95276397],[115,-0.89193851],[143,-0.97489357],[171,-0.077930979],[199,-0.0041738143],[227,0.78503597]]],[127,63,[[0,0.96597999],[2,0.29278213],[7,0.95154881],[9,-0.88364202],[15,0.91735423],[21,0.87091184],[27,0.49962088],[33,-0.63084257],[39,-0.51330245],[45,-0.12031923],[47,-0.21834531],[53,-0.69341242]]],[127,7,[[0,-0.95662224],[2,-0.25860712],[4,0.3764298],[6,-0.20464791]]],[127,199,[[0,0.9800666],[20,0.37487498],[32,-0.6704756],[55,-0.58822143],[67,0.6895408],[79,-0.061883718],[102,0.33314893],[114,0.4861818],[137,-0.19586059],[149,0.13358164],[161,0.11320557],[184,0.044395003]]],[127,71,[[0,0.96912962],[5,-0.95216966],[10,-0.76759732],[15,-0.93108183],[20,0.48851806],[25,-0.47350317],[33,0.7715286],[41,0.5821718],[46,0.23261079],[51,-0.56611478],[56,-0.24239485],[61,0.53819376]]],[127,127,[[0,0.9800666],[6,-0.24339725],[14,0.94891],[22,0.52714032],[35,-0.55223083],[48,0.60725224],[56,-0.67732877],[64,0.99958909],[80,-0.93240815],[93,-0.10542503],[101,0.32175165],[109,0.95982146]]],[127,511,[[0,0.9800666],[224,0.12834892],[230,-0.86484683],[236,0.33924019],[242,0.60300177],[248,-0.74441206],[254,-0.049517386],[481,0.205192],[487,-0.0043586651],[493,-0.47829434],[499,0.48342904],[505,-0.83149594]]]]};

function rng(seed) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => (u() + u() + u() + u() - 2) * 1.7320508;   // roughly unit variance
  return { u, n, vec: (len, s = 1) => Float32Array.from({ length: len }, () => n() * s) };
}
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function toHalf(x) {   // float -> fp16 bits, round to nearest even
  f32[0] = x;
  const b = u32[0], sign = (b >>> 16) & 0x8000, exp = ((b >>> 23) & 255) - 127, man = b & 0x7fffff;
  if (exp > 15) return sign | 0x7c00;
  if (exp >= -14) {
    let h = ((exp + 15) << 10) | (man >>> 13);
    const rem = man & 0x1fff;
    if (rem > 0x1000 || (rem === 0x1000 && (h & 1))) h++;
    return sign | h;
  }
  if (exp < -25) return sign;
  const m = man | 0x800000, shift = -exp - 1;   // subnormal: value = m * 2^(exp - 23), unit 2^-24
  let h = m >>> shift;
  const rem = m & ((1 << shift) - 1), half = 1 << (shift - 1);
  if (rem > half || (rem === half && (h & 1))) h++;
  return sign | h;
}
function fromHalf(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, m = h & 1023;
  return s * (e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15));
}

// Pack a float matrix [N, K] the way run/pack.py does and return { rec: bytes for the GPU, deq: the float64
// values the kernel must reproduce }.
function packQ4(w, N, K, G = 32) {
  const codes = new Uint8Array(N * K / 2), scales = new Uint16Array(N * K / G), deq = new Float64Array(N * K);
  for (let n = 0; n < N; n++) for (let g = 0; g < K / G; g++) {
    let amax = 1e-12;
    for (let k = 0; k < G; k++) amax = Math.max(amax, Math.abs(w[n * K + g * G + k]));
    const hb = toHalf(amax / 7), s = Math.max(fromHalf(hb), 6.1e-5);
    scales[n * (K / G) + g] = toHalf(s);
    const sq = fromHalf(scales[n * (K / G) + g]);
    for (let k = 0; k < G; k++) {
      const i = n * K + g * G + k, c = Math.max(-7, Math.min(7, Math.round(w[i] / sq)));
      deq[i] = c * sq;
      codes[i >> 1] |= (c + 8) << ((i & 1) * 4);
    }
  }
  return { W: codes, S: scales, deq };
}
function packI8(w, N, K) {
  const codes = new Int8Array(N * K), scales = new Float32Array(N), deq = new Float64Array(N * K);
  for (let n = 0; n < N; n++) {
    let amax = 1e-12;
    for (let k = 0; k < K; k++) amax = Math.max(amax, Math.abs(w[n * K + k]));
    scales[n] = amax / 127;
    for (let k = 0; k < K; k++) { const c = Math.max(-127, Math.min(127, Math.round(w[n * K + k] / scales[n]))); codes[n * K + k] = c; deq[n * K + k] = c * scales[n]; }
  }
  return { W: codes, S: scales, deq };
}
function packBf16(w, N, K) {
  const bits = new Uint16Array(N * K), deq = new Float64Array(N * K), f = new Float32Array(1), u = new Uint32Array(f.buffer);
  for (let i = 0; i < N * K; i++) { f[0] = w[i]; bits[i] = u[0] >>> 16; u[0] = bits[i] << 16; deq[i] = f[0]; }
  return { W: bits, S: null, deq };
}
const PACK = { q4: packQ4, i8: packI8, bf16: packBf16 };

// erf in float64 (the kernel's is Abramowitz & Stegun 7.1.26): the Taylor series below 3, where it loses at most
// e^9 ulps to cancellation, and the continued fraction of erfc above.
const erf = (x) => {
  const a = Math.abs(x);
  if (a < 3) {
    let sum = a, term = a;
    for (let n = 1; n < 200; n++) { term *= -a * a / n; const d = term / (2 * n + 1); sum += d; if (Math.abs(d) < 1e-17 * Math.abs(sum)) break; }
    return Math.sign(x) * (2 / Math.sqrt(Math.PI)) * sum;
  }
  let f = a;
  for (let k = 60; k >= 1; k--) f = a + (k / 2) / f;
  return Math.sign(x) * (1 - Math.exp(-a * a) / (Math.sqrt(Math.PI) * f));
};
const ACTS = { none: (x) => x, gelu: (x) => 0.5 * x * (1 + erf(x / Math.SQRT2)), qgelu: (x) => x / (1 + Math.exp(-1.702 * x)) };

function maxErr(got, ref) {
  let d = 0, m = 0;
  for (let i = 0; i < ref.length; i++) { d = Math.max(d, Math.abs(got[i] - ref[i])); m = Math.max(m, Math.abs(ref[i])); }
  if (got.length < ref.length || !Number.isFinite(d)) return Infinity;
  return d / (m || 1);
}

// ---- cases --------------------------------------------------------------------------------------------------

async function mmCase(dev, { fmt, bias, act, acc, T, K, Nfull, n0, N, xrow, yrow, seed }) {
  const R = rng(seed), r = new Runner(dev);
  const w = R.vec(Nfull * K, 0.2), pk = PACK[fmt](w, Nfull, K);
  const xRows = T + xrow, yRows = T + yrow + 1;
  const x = R.vec(xRows * K);
  x.fill(0, (xrow + 1) * K, (xrow + 2) * K);   // a zero row: the output must be exactly the bias (SAM's padded tokens)
  const b = bias ? R.vec(Nfull) : null, y0 = R.vec(yRows * N);
  const X = r.data(x, "x"), Y = r.data(y0, "y");
  const rec = { fmt, N: Nfull, K, G: 32, W: r.data(pk.W, "w"), S: pk.S ? r.data(pk.S, "s") : null, B: b ? r.data(b, "b") : null };
  const list = [];
  mm(r, list, rec, X, Y, { T, n0, N, xrow, yrow, act, acc });
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, yRows * N);
  const ref = Float64Array.from(y0);
  for (let t = 0; t < T; t++) for (let n = 0; n < N; n++) {
    let s = 0;
    for (let k = 0; k < K; k++) s += x[(xrow + t) * K + k] * pk.deq[(n0 + n) * K + k];
    if (b) s += b[n0 + n];
    s = ACTS[act](s);
    ref[(yrow + t) * N + n] = acc ? y0[(yrow + t) * N + n] + s : s;
  }
  let err = maxErr(got, ref);
  if (bias && !acc && act === "none") for (let n = 0; n < N; n++) if (got[(yrow + 1) * N + n] !== b[n0 + n]) err = Infinity;
  r.destroy();
  return err;
}

async function normCase(dev, { D, rows, xrow, yrow, eps, seed }) {
  const R = rng(seed), r = new Runner(dev);
  const x = R.vec((rows + xrow) * D, 3).map((v, i) => v + 2 * Math.sin(i)), g = R.vec(D), b = R.vec(D), y0 = R.vec((rows + yrow + 1) * D);
  const Y = r.data(y0, "y"), list = [];
  norm(r, list, { G: r.data(g, "g"), B: r.data(b, "b") }, r.data(x, "x"), Y, { D, rows, eps, xrow, yrow });
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, y0.length), ref = Float64Array.from(y0);
  for (let t = 0; t < rows; t++) {
    let mu = 0, va = 0;
    for (let k = 0; k < D; k++) mu += x[(xrow + t) * D + k];
    mu /= D;
    for (let k = 0; k < D; k++) va += (x[(xrow + t) * D + k] - mu) ** 2;
    va /= D;
    for (let k = 0; k < D; k++) ref[(yrow + t) * D + k] = (x[(xrow + t) * D + k] - mu) / Math.sqrt(va + eps) * g[k] + b[k];
  }
  r.destroy();
  return maxErr(got, ref);
}

// patchify + matmul against a direct stride-ps convolution with bias.
async function patchCase(dev, { S, ps, N, seed }) {
  const R = rng(seed), r = new Runner(dev), g = S / ps, K = 3 * ps * ps;
  const px = R.vec(3 * S * S), w = R.vec(N * K, 0.1), b = R.vec(N), pk = packQ4(w, N, K);
  const P = r.buf(g * g * K, "patches"), Y = r.buf(g * g * N, "y"), list = [];
  r.step(list, "patchify", () => PATCHIFY, { a: [S, ps, 3, g] }, [r.data(px, "px"), P], grid(g * g * K));
  mm(r, list, { fmt: "q4", N, K, G: 32, W: r.data(pk.W, "w"), S: r.data(pk.S, "s"), B: r.data(b, "b") }, P, Y, { T: g * g });
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, g * g * N), ref = new Float64Array(g * g * N);
  for (let py = 0; py < g; py++) for (let pxx = 0; pxx < g; pxx++) for (let n = 0; n < N; n++) {
    let s = b[n];
    for (let c = 0; c < 3; c++) for (let ky = 0; ky < ps; ky++) for (let kx = 0; kx < ps; kx++)
      s += px[(c * S + py * ps + ky) * S + pxx * ps + kx] * pk.deq[n * K + (c * ps + ky) * ps + kx];
    ref[(py * g + pxx) * N + n] = s;
  }
  r.destroy();
  return maxErr(got, ref);
}

// The separable taps applied in float64: out[oy, ox] = sum wy wx table[y, x].
function applyTaps(tp, M, dst, at) {
  const f = new Float32Array(tp.buffer), st = M + 2;
  return (oy, ox) => {
    let s = 0;
    for (let a = 0; a < tp[oy * st + 1]; a++) {
      let row = 0;
      for (let b = 0; b < tp[ox * st + 1]; b++) row += f[ox * st + 2 + b] * at(tp[oy * st] + a, tp[ox * st] + b);
      s += f[oy * st + 2 + a] * row;
    }
    return s;
  };
}
function tapsVsTorch() {
  let err = 0;
  for (const [src, dst, pts] of TORCH.bicubic_aa) {
    const { M, taps } = resizeTaps(src, dst);
    const at = (y, x) => Math.fround(Math.sin(0.37 * y + 1.3 * x * x / src + 0.5));
    const out = applyTaps(taps, M, dst, at);
    for (const [y, x, v] of pts) err = Math.max(err, Math.abs(out(y, x) - v));
  }
  return err;   // values are O(1)
}
function linearVsTorch() {
  let err = 0;
  for (const [src, dst, pts] of TORCH.linear) {
    const v = Float32Array.from({ length: src * 2 }, (_, i) => (i % 2 ? 0 : Math.cos(0.11 * (i / 2) ** 1.5 + 0.2)));   // [src, 2]: column 1 is zero
    const out = resizeLinear(v, src, 2, dst);
    for (const [i, x] of pts) err = Math.max(err, Math.abs(out[i * 2] - x), Math.abs(out[i * 2 + 1]));
  }
  return err;
}
async function resampleCase(dev, { src, dst, E, prow, yrow, seed }) {
  const R = rng(seed), r = new Runner(dev);
  const pt = R.vec((prow + src * src) * E), y0 = R.vec((yrow + dst * dst + 1) * E), { M, taps } = resizeTaps(src, dst);
  const Y = r.data(y0, "y"), list = [];
  r.step(list, "resample", () => RESAMPLE, { a: [dst, E, src, M], b: [prow, yrow] }, [r.data(pt, "pt"), r.data(taps, "taps"), Y], grid(dst * dst * E));
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, y0.length), ref = Float64Array.from(y0);
  for (let e = 0; e < E; e++) {
    const out = applyTaps(taps, M, dst, (y, x) => pt[(prow + y * src + x) * E + e]);
    for (let oy = 0; oy < dst; oy++) for (let ox = 0; ox < dst; ox++) ref[(yrow + oy * dst + ox) * E + e] += out(oy, ox);
  }
  r.destroy();
  return maxErr(got, ref);
}

const softmaxRow = (sc) => { const m = Math.max(...sc); const e = sc.map((s) => Math.exp(s - m)); const z = e.reduce((a, b) => a + b, 0); return e.map((x) => x / z); };

// SAM's windowed attention the literal way: pad the grid to a multiple of 14 with tokens whose q, k, v are the
// bias row, attend inside each window with rel_pos_h / rel_pos_w indexed by (query - key + 13), keep real tokens.
async function wattnCase(dev, { G, heads, seed }) {
  const R = rng(seed), r = new Runner(dev), T = G * G, st = heads * HD, sc = HD ** -0.5, NR = 2 * WIN - 1;
  const q = R.vec((T + 1) * st), k = R.vec((T + 1) * st), v = R.vec((T + 1) * st), rel = R.vec(2 * NR * HD, 0.3), o0 = R.vec((T + 1) * st);
  const O = r.data(o0, "o"), list = [];
  windowAttention(r, list, r.data(q, "q"), r.data(k, "k"), r.data(v, "v"), r.data(rel, "rel"), O, { G, heads, stride: st, pad: T });
  await r.finish();
  r.submit(list);
  const got = await r.read(O, o0.length), ref = Float64Array.from(o0);   // the pad row and nothing else must stay as it was
  const nw = Math.ceil(G / WIN), tokOf = (y, x) => (y < G && x < G ? y * G + x : T);
  for (let wy = 0; wy < nw; wy++) for (let wx = 0; wx < nw; wx++) for (let h = 0; h < heads; h++)
    for (let qy = 0; qy < WIN; qy++) for (let qx = 0; qx < WIN; qx++) {
      const tq = tokOf(wy * WIN + qy, wx * WIN + qx);
      if (tq === T) continue;
      const qv = q.subarray(tq * st + h * HD, tq * st + (h + 1) * HD), scores = [], toks = [];
      for (let ky = 0; ky < WIN; ky++) for (let kx = 0; kx < WIN; kx++) {
        const tk = tokOf(wy * WIN + ky, wx * WIN + kx);
        let s = 0, bh = 0, bw = 0;
        for (let e = 0; e < HD; e++) {
          s += qv[e] * k[tk * st + h * HD + e];
          bh += qv[e] * rel[(qy - ky + WIN - 1) * HD + e];
          bw += qv[e] * rel[(NR + qx - kx + WIN - 1) * HD + e];
        }
        scores.push(s * sc + bh + bw); toks.push(tk);
      }
      const pr = softmaxRow(scores);
      for (let e = 0; e < HD; e++) {
        let a = 0;
        for (let j = 0; j < pr.length; j++) a += pr[j] * v[toks[j] * st + h * HD + e];
        ref[tq * st + h * HD + e] = a;
      }
    }
  r.destroy();
  return maxErr(got, ref);
}

// Global attention with the decomposed relative-position bias, one head per dispatch from its relbias table,
// against materialized scores: q.k / 8 + q.Rh[qh - kh + G - 1] + q.Rw[qw - kw + G - 1], Rh / Rw from 127-row
// tables resized as get_rel_pos does.
async function gattnCase(dev, { G, heads, seed }) {
  const R = rng(seed), r = new Runner(dev), T = G * G, st = heads * HD, sc = HD ** -0.5, n = 2 * G - 1;
  const q = R.vec((T + 1) * st), k = R.vec((T + 1) * st), v = R.vec((T + 1) * st);
  const rel = relPosTable(R.vec(127 * HD, 0.3), R.vec(127 * HD, 0.3), G);
  const Q = r.data(q, "q"), K = r.data(k, "k"), V = r.data(v, "v"), RT = r.data(rel, "rel"), TB = r.buf(T * 2 * G, "tb"), O = r.buf((T + 1) * st, "o"), list = [];
  for (let h = 0; h < heads; h++) {
    relbias(r, list, Q, RT, TB, { T, G, head: h, qs: st });
    attention(r, list, Q, K, V, O, { Tq: T, Tk: T, heads: 1, head0: h, qs: st, ks: st, os: st, G, TB });
  }
  await r.finish();
  r.submit(list);
  const got = await r.read(O, (T + 1) * st), ref = new Float64Array((T + 1) * st);
  for (let h = 0; h < heads; h++) for (let i = 0; i < T; i++) {
    const qv = q.subarray(i * st + h * HD, i * st + (h + 1) * HD), qh = Math.floor(i / G), qw = i % G, scores = [];
    for (let j = 0; j < T; j++) {
      const kh = Math.floor(j / G), kw = j % G;
      let s = 0, bh = 0, bw = 0;
      for (let e = 0; e < HD; e++) {
        s += qv[e] * k[j * st + h * HD + e];
        bh += qv[e] * rel[(qh - kh + G - 1) * HD + e];
        bw += qv[e] * rel[(n + qw - kw + G - 1) * HD + e];
      }
      scores.push(s * sc + bh + bw);
    }
    const pr = softmaxRow(scores);
    for (let e = 0; e < HD; e++) {
      let a = 0;
      for (let j = 0; j < T; j++) a += pr[j] * v[j * st + h * HD + e];
      ref[i * st + h * HD + e] = a;
    }
  }
  r.destroy();
  return maxErr(got, ref);
}

// Plain attention over a fused [T, q | k | v] buffer (CLIP's layout), all heads in one dispatch.
async function fusedAttnCase(dev, { T, heads, seed }) {
  const R = rng(seed), r = new Runner(dev), E = heads * HD, sc = HD ** -0.5;
  const qkv = R.vec(T * 3 * E), B = r.data(qkv, "qkv"), O = r.buf(T * E, "o"), list = [];
  attention(r, list, B, B, B, O, { Tq: T, Tk: T, heads, qs: 3 * E, ks: 3 * E, ko: E, vo: 2 * E, os: E });
  await r.finish();
  r.submit(list);
  const got = await r.read(O, T * E), ref = new Float64Array(T * E);
  for (let h = 0; h < heads; h++) for (let i = 0; i < T; i++) {
    const scores = [];
    for (let j = 0; j < T; j++) { let s = 0; for (let e = 0; e < HD; e++) s += qkv[i * 3 * E + h * HD + e] * qkv[j * 3 * E + E + h * HD + e]; scores.push(s * sc); }
    const pr = softmaxRow(scores);
    for (let e = 0; e < HD; e++) { let a = 0; for (let j = 0; j < T; j++) a += pr[j] * qkv[j * 3 * E + 2 * E + h * HD + e]; ref[i * E + h * HD + e] = a; }
  }
  r.destroy();
  return maxErr(got, ref);
}

// unfold + matmul, in two row chunks, against a direct 3 x 3 convolution (padding 1, no bias).
async function convCase(dev, { wi, C, N, stride, fmt, seed }) {
  const R = rng(seed), r = new Runner(dev), wo = Math.floor((wi - 1) / stride) + 1, K = 9 * C, rows = wo * wo;
  const x = R.vec(wi * wi * C), w = R.vec(N * K, 0.1), pk = PACK[fmt](w, N, K);
  const X = r.data(x, "x"), cap = Math.ceil(rows / 2), Ucol = r.buf(cap * K, "cols"), Y = r.buf(rows * N, "y"), list = [];
  const rec = { fmt, N, K, G: 32, W: r.data(pk.W, "w"), S: r.data(pk.S, "s"), B: null };
  for (let r0 = 0; r0 < rows; r0 += cap) {
    const n = Math.min(cap, rows - r0);
    r.step(list, "unfold3", () => UNFOLD3, { a: [wi, C, stride, wo], b: [r0, n] }, [X, Ucol], grid(n * K));
    mm(r, list, rec, Ucol, Y, { T: n, yrow: r0 });
  }
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, rows * N), ref = new Float64Array(rows * N);
  for (let oy = 0; oy < wo; oy++) for (let ox = 0; ox < wo; ox++) for (let n = 0; n < N; n++) {
    let s = 0;
    for (let c = 0; c < C; c++) for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
      const iy = oy * stride + ky - 1, ix = ox * stride + kx - 1;
      if (iy >= 0 && iy < wi && ix >= 0 && ix < wi) s += x[(iy * wi + ix) * C + c] * pk.deq[n * K + c * 9 + ky * 3 + kx];
    }
    ref[(oy * wo + ox) * N + n] = s;
  }
  r.destroy();
  return maxErr(got, ref);
}

// An elementwise kernel over more than 65,535 workgroups, which the dispatch has to fold into a 2-D grid
// (S = 2048 does this for the neck's 3 x 3 convolution): every element of a 16.8 M element im2col.
async function bigGridCase(dev, { wi, C, rows, seed }) {
  const R = rng(seed), r = new Runner(dev), K = 9 * C, g = grid(rows * K);
  if (g.length !== 2) throw new Error(`${rows * K} elements fit a 1-D grid; the case tests nothing`);
  const x = R.vec(wi * wi * C), Y = r.buf(rows * K, "y"), list = [];
  r.step(list, "unfold3", () => UNFOLD3, { a: [wi, C, 1, wi], b: [0, rows] }, [r.data(x, "x"), Y], g);
  await r.finish();
  r.submit(list);
  const got = await r.read(Y, rows * K);
  let bad = 0;
  for (let t = 0; t < rows; t++) {
    const oy = Math.floor(t / wi), ox = t % wi;
    for (let c = 0; c < C; c++) for (let j = 0; j < 9; j++) {
      const iy = oy + Math.floor(j / 3) - 1, ix = ox + (j % 3) - 1;
      const want = iy >= 0 && iy < wi && ix >= 0 && ix < wi ? x[(iy * wi + ix) * C + c] : 0;
      if (got[t * K + c * 9 + j] !== want) bad++;
    }
  }
  r.destroy();
  return bad;
}

async function rowsCase(dev, { q, seed }) {
  const R = rng(seed), r = new Runner(dev), E = 64, D = 40, T = q * q;
  const cls = R.vec(E), pos = R.vec(2 * E), sam = R.vec(T * E), clip = R.vec((T + 1) * E), prj = R.vec(T * D), nl = R.vec(D), sep = R.vec(D);
  const A = r.buf((T + 1) * E, "a"), C = r.buf(T * 2 * E, "c"), I = r.buf((q * (q + 1) + 1) * D, "i"), list = [];
  r.step(list, "clsrows", () => CLSROWS, { a: [T, E] }, [r.data(cls, "cls"), r.data(pos, "pos"), r.data(sam, "sam"), A], grid((T + 1) * E));
  r.step(list, "cat2", () => CAT2, { a: [T, E, E, 1] }, [r.data(clip, "clip"), r.data(sam, "sam2"), C], grid(T * 2 * E));
  r.step(list, "imgrows", () => IMGROWS, { a: [q, D] }, [r.data(prj, "prj"), r.data(nl, "nl"), r.data(sep, "sep"), I], grid((q * (q + 1) + 1) * D));
  await r.finish();
  r.submit(list);
  const a = await r.read(A, (T + 1) * E), c = await r.read(C, T * 2 * E), im = await r.read(I, (q * (q + 1) + 1) * D);
  let bad = 0;
  for (let e = 0; e < E; e++) if (a[e] !== Math.fround(cls[e] + pos[e])) bad++;
  for (let i = 0; i < T * E; i++) if (a[E + i] !== sam[i]) bad++;
  for (let t = 0; t < T; t++) for (let e = 0; e < E; e++) { if (c[t * 2 * E + e] !== clip[(t + 1) * E + e]) bad++; if (c[t * 2 * E + E + e] !== sam[t * E + e]) bad++; }
  let row = 0;
  for (let y = 0; y < q; y++) {
    for (let x = 0; x < q; x++, row++) for (let d = 0; d < D; d++) if (im[row * D + d] !== prj[(y * q + x) * D + d]) bad++;
    for (let d = 0; d < D; d++) if (im[row * D + d] !== nl[d]) bad++;
    row++;
  }
  for (let d = 0; d < D; d++) if (im[row * D + d] !== sep[d]) bad++;
  r.destroy();
  return bad;   // copies: exact or wrong
}

export const CASES = [
  ["mm q4 bias (row window, row offsets, zero row = bias)", (d) => mmCase(d, { fmt: "q4", bias: true, act: "none", acc: false, T: 70, K: 96, Nfull: 256, n0: 64, N: 128, xrow: 3, yrow: 2, seed: 1 })],
  ["mm q4 bias gelu", (d) => mmCase(d, { fmt: "q4", bias: true, act: "gelu", acc: false, T: 129, K: 160, Nfull: 64, n0: 0, N: 64, xrow: 0, yrow: 0, seed: 2 })],
  ["mm q4 bias accumulate (chunk into rows)", (d) => mmCase(d, { fmt: "q4", bias: true, act: "none", acc: true, T: 64, K: 384, Nfull: 128, n0: 0, N: 128, xrow: 0, yrow: 5, seed: 3 })],
  ["mm q4 no bias", (d) => mmCase(d, { fmt: "q4", bias: false, act: "none", acc: false, T: 5, K: 288, Nfull: 64, n0: 0, N: 64, xrow: 0, yrow: 0, seed: 4 })],
  ["mm i8 bias quick-gelu", (d) => mmCase(d, { fmt: "i8", bias: true, act: "qgelu", acc: false, T: 65, K: 128, Nfull: 192, n0: 128, N: 64, xrow: 1, yrow: 0, seed: 5 })],
  ["mm i8 accumulate, no bias", (d) => mmCase(d, { fmt: "i8", bias: false, act: "none", acc: true, T: 33, K: 80, Nfull: 64, n0: 0, N: 64, xrow: 0, yrow: 1, seed: 6 })],
  ["mm bf16 bias gelu", (d) => mmCase(d, { fmt: "bf16", bias: true, act: "gelu", acc: false, T: 40, K: 64, Nfull: 128, n0: 64, N: 64, xrow: 2, yrow: 0, seed: 7 })],
  ["layernorm 768", (d) => normCase(d, { D: 768, rows: 9, xrow: 1, yrow: 2, eps: 1e-6, seed: 8 })],
  ["layernorm 1024", (d) => normCase(d, { D: 1024, rows: 3, xrow: 0, yrow: 0, eps: 1e-5, seed: 9 })],
  ["layernorm2d 256", (d) => normCase(d, { D: 256, rows: 70, xrow: 0, yrow: 0, eps: 1e-6, seed: 10 })],
  ["patch embedding (patchify + mm) vs conv 16 stride 16", (d) => patchCase(d, { S: 64, ps: 16, N: 64, seed: 11 })],
  ["bicubic-antialias taps vs torch (11 sizes)", async () => tapsVsTorch()],
  ["linear rel-pos resize vs torch (7 sizes)", async () => linearVsTorch()],
  ["resample-add upsample 6 -> 9", (d) => resampleCase(d, { src: 6, dst: 9, E: 12, prow: 0, yrow: 0, seed: 12 })],
  ["resample-add downsample 16 -> 5, row offsets", (d) => resampleCase(d, { src: 16, dst: 5, E: 7, prow: 1, yrow: 1, seed: 13 })],
  ["resample-add identity 8 -> 8", (d) => resampleCase(d, { src: 8, dst: 8, E: 5, prow: 1, yrow: 1, seed: 14 })],
  ["window attention, 17 x 17 grid (4 padded windows)", (d) => wattnCase(d, { G: 17, heads: 2, seed: 15 })],
  ["window attention, 4 x 4 grid (one mostly padded window)", (d) => wattnCase(d, { G: 4, heads: 3, seed: 16 })],
  ["window attention, 28 x 28 grid (no padding)", (d) => wattnCase(d, { G: 28, heads: 1, seed: 17 })],
  ["global attention + rel-pos bias, 12 x 12 grid", (d) => gattnCase(d, { G: 12, heads: 3, seed: 18 })],
  ["global attention + rel-pos bias, 8 x 8 grid", (d) => gattnCase(d, { G: 8, heads: 2, seed: 19 })],
  ["global attention + rel-pos bias, 20 x 20 grid", (d) => gattnCase(d, { G: 20, heads: 1, seed: 20 })],
  ["attention, fused qkv, 65 tokens", (d) => fusedAttnCase(d, { T: 65, heads: 4, seed: 21 })],
  ["attention, fused qkv, 257 tokens", (d) => fusedAttnCase(d, { T: 257, heads: 2, seed: 22 })],
  ["conv 3x3 stride 1 (unfold + mm q4, 2 chunks)", (d) => convCase(d, { wi: 6, C: 32, N: 64, stride: 1, fmt: "q4", seed: 23 })],
  ["conv 3x3 stride 2 (unfold + mm q4)", (d) => convCase(d, { wi: 8, C: 32, N: 128, stride: 2, fmt: "q4", seed: 24 })],
  ["conv 3x3 stride 2 (unfold + mm i8)", (d) => convCase(d, { wi: 4, C: 16, N: 64, stride: 2, fmt: "i8", seed: 25 })],
  ["class row, concat, image rows (exact copies)", (d) => rowsCase(d, { q: 3, seed: 26 })],
  ["im2col over a 2-D dispatch grid (16.8 M elements, exact copies)", (d) => bigGridCase(d, { wi: 86, C: 256, rows: 7300, seed: 27 })],
];

export async function runVisionOps(device, { only = "", log = () => {} } = {}) {
  const out = [];
  for (const [name, run] of CASES) {
    if (only && !name.includes(only)) continue;
    let err;
    try { err = await run(device); } catch (e) { err = NaN; log(`  ${name}: ${e && e.message || e}`); }
    const pass = err <= TOL;
    out.push({ name, err, pass });
    log(`${pass ? "ok  " : "FAIL"} ${name}: ${Number(err).toExponential(2)}`);
  }
  return out;
}
