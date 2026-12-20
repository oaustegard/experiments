// UNetTrainer: forward and backward (to every parameter) of wgsl-image-diffusion's 23.2M-parameter U-Net
// (train/model.py) in WebGPU compute shaders, on webgpu-kit's conv.js, convnorm.js, kernels.js and unet.js.
//
// Mapping of the model onto kit kernels:
//   conv 3x3 / 1x1        conv.js, with the GroupNorm affine + SiLU applied on load (xf 1; xf 2 = affine only before q, k, v)
//   FiLM                  z' = z (1 + sc) + sh after GroupNorm: unet.js `film` rewrites the (a, b) pair of the GN state
//                         per (image, channel) into a second buffer, which the conv applies on load. The emb Linear
//                         (silu(e) -> 2C) is two `mm`s and a bias add; its backward is `film_bwd` (dz', dsc, dsh) + mm.
//   stride-2 down conv    unet.js conv3s2, conv3s2_dx, conv3s2_dw
//   attention             1x1 qkv conv -> NCHW -> token rows (to_tok) -> kernels.js attn / attn_bq / attn_bkv with
//                         S = H*W, isLocal 0, no rope (heads of 64: H = 256, NH = 4) -> from_tok -> 1x1 proj + residual
//   nearest-up + concat   unet.js cat_up (+ cat_bwd_a / cat_bwd_b)
//   time / class embedding  mm, bias_add, silu_f; conditioning is a float weight row per image over the nclass + 1 class
//                         rows (a one-hot is a class, the null class is the last row); the sinusoidal t embedding is an input
//   loss                  mse_loss (rectified flow: mean((v - (eps - x0))^2))
//
// Parameters: one flat PRM (f32) in model.py's named_parameters order. A conv weight is stored [Cin][K][K][Cout] (the kit's
// layout) with its bias right after; GroupNorm gamma, beta; Linear weight [out][in] as torch. pack()/unpack() convert from /
// to torch-layout tensors by name. GRD has the same layout; gradients accumulate across micro-batches (zeroGrad() per step).
//
// Every activation has a gradient buffer that is cleared at the start of the backward, and every writer into one
// accumulates, so a tensor used twice (skip connections, residuals) sums correctly.

import { SpecRunner } from "./webgpu-kit/train/spec.js";
import { kernels } from "./webgpu-kit/train/kernels.js";
import { convKernels, convDwParts, recordConv, recordConvDx, recordConvDw } from "./webgpu-kit/train/conv.js";
import { convNormKernels } from "./webgpu-kit/train/convnorm.js";
import { unetKernels, recordConv3s2, recordConv3s2Dx, recordConv3s2Dw, g256 } from "./webgpu-kit/train/unet.js";

export const GROUPS = 16, GN_EPS = 1e-5, EMB = 256, TDIM = 128, HEAD_DIM = 64;
export const CH = [128, 192, 256, 256], ATTN = [false, false, true, true];

// model.py layout(): [kind, name, cin, cout]
export function layout() {
  const ops = [["conv_in", "conv_in", 3, CH[0]]];
  let c = CH[0];
  CH.forEach((ch, lv) => {
    for (const b of "ab") {
      ops.push(["res", `e${lv}${b}`, c, ch]); c = ch;
      if (ATTN[lv]) ops.push(["attn", `e${lv}${b}_at`, ch, ch]);
    }
    ops.push(["skip", `h${lv}`, ch, ch]);
    if (lv < CH.length - 1) ops.push(["down", `d${lv}`, ch, ch]);
  });
  ops.push(["res", "m1", c, c], ["attn", "m_at", c, c], ["res", "m2", c, c]);
  for (let lv = CH.length - 1; lv >= 0; lv--) {
    const ch = CH[lv];
    ops.push(["upcat", `h${lv}`, c, c + ch]);
    ops.push(["res", `u${lv}a`, c + ch, ch]); c = ch;
    if (ATTN[lv]) ops.push(["attn", `u${lv}a_at`, ch, ch]);
    ops.push(["res", `u${lv}b`, ch, ch]);
    if (ATTN[lv]) ops.push(["attn", `u${lv}b_at`, ch, ch]);
  }
  ops.push(["out", "out", c, 3]);
  return ops;
}

// Flat parameter layout in named_parameters order: [{ name, shape, offset, size, kind }] and the total size.
export function paramLayout(nclass = 3) {
  const out = []; let off = 0;
  const push = (name, shape, kind) => { const size = shape.reduce((a, b) => a * b, 1); out.push({ name, shape, offset: off, size, kind }); off += size; };
  const lin = (p, i, o) => { push(`${p}.weight`, [o, i], "lin_w"); push(`${p}.bias`, [o], "bias"); };
  const conv = (p, ci, co, K) => { push(`${p}.weight`, [co, ci, K, K], "conv_w"); push(`${p}.bias`, [co], "bias"); };
  const gn = (p, c) => { push(`${p}.weight`, [c], "gn"); push(`${p}.bias`, [c], "gn"); };
  lin("t1", TDIM, EMB); lin("t2", EMB, EMB); push("cls.weight", [nclass + 1, EMB], "emb");
  for (const [kind, name, cin, cout] of layout()) {
    if (kind === "conv_in" || kind === "down") conv(name, cin, cout, 3);
    else if (kind === "res") {
      gn(`${name}.n1`, cin); conv(`${name}.c1`, cin, cout, 3); lin(`${name}.emb`, EMB, 2 * cout);
      gn(`${name}.n2`, cout); conv(`${name}.c2`, cout, cout, 3);
      if (cin !== cout) conv(`${name}.skip`, cin, cout, 1);
    } else if (kind === "attn") { gn(`${name}.norm`, cout); conv(`${name}.qkv`, cout, 3 * cout, 1); conv(`${name}.proj`, cout, cout, 1); }
    else if (kind === "out") { gn("n_out", cin); conv("conv_out", cin, cout, 3); }
  }
  return { layout: out, n: off };
}

// torch-layout tensors { name: Float32Array } -> the flat PRM array (conv weights permuted [Co][Ci][K][K] -> [Ci][K][K][Co])
export function pack(tensors, nclass = 3) {
  const pl = paramLayout(nclass), flat = new Float32Array(pl.n);
  for (const e of pl.layout) {
    const src = tensors[e.name];
    if (!src || src.length !== e.size) throw new Error(`pack: ${e.name}: ${src?.length} values, expected ${e.size}`);
    if (e.kind === "conv_w") {
      const [Co, Ci, K1, K2] = e.shape, KK = K1 * K2;
      for (let co = 0; co < Co; co++) for (let ci = 0; ci < Ci; ci++) for (let k = 0; k < KK; k++) flat[e.offset + (ci * KK + k) * Co + co] = src[(co * Ci + ci) * KK + k];
    } else flat.set(src, e.offset);
  }
  return flat;
}
export function unpack(flat, nclass = 3) {
  const out = {};
  for (const e of paramLayout(nclass).layout) {
    const dst = new Float32Array(e.size);
    if (e.kind === "conv_w") {
      const [Co, Ci, K1, K2] = e.shape, KK = K1 * K2;
      for (let co = 0; co < Co; co++) for (let ci = 0; ci < Ci; ci++) for (let k = 0; k < KK; k++) dst[(co * Ci + ci) * KK + k] = flat[e.offset + (ci * KK + k) * Co + co];
    } else dst.set(flat.subarray(e.offset, e.offset + e.size));
    out[e.name] = dst;
  }
  return out;
}

// Dw pixel chunk: a power of two >= 256 that keeps the number of weight-gradient slices Z (N x chunks) <= 256.
function chunkFor(N, HW) { let c = 256; while (N * Math.ceil(HW / c) > 256) c *= 2; return c; }

export class UNetTrainer extends SpecRunner {
  // opts: { N (images per micro-batch), res (input resolution, divisible by 8), nclass = 3, train = true }
  static async create(device, opts) {
    const t = new UNetTrainer(device, { maxSlots: 8192 });
    await t.#init(opts);
    return t;
  }

  async #init({ N, res, nclass = 3, train = true, optim = false }) {
    if (res % 8 || res < 8) throw new Error("res must be a multiple of 8");
    const kk = kernels({ H: CH[3], NH: CH[3] / HEAD_DIM, D: HEAD_DIM, I: 64 });
    const kit = {}; for (const k of ["mm", "sumz", "copy", "attn", "attn_bq", "attn_bkv", "sqsum", "norm"]) kit[k] = kk[k];
    await this.compile({ ...convKernels(), ...convNormKernels(), ...unetKernels(), ...kit });
    this.N = N; this.res = res; this.nclass = nclass; this.train = train;
    const pl = paramLayout(nclass);
    this.layout = pl.layout; this.nParams = pl.n;
    this.off = Object.fromEntries(pl.layout.map((x) => [x.name, x.offset]));
    const f = (n) => this.buf("", n);
    let maxG = 0, maxC = 0, dwMax = 16;
    this.allActs = [];
    const act = (c, r) => { const n = N * c * r * r; maxG = Math.max(maxG, n); maxC = Math.max(maxC, c); const o = { buf: f(n), c, r, grad: train ? f(n) : null }; this.allActs.push(o); return o; };
    const gns = (C) => f(2 * N * C + 2 * N * GROUPS);
    const dwc = (s) => { const pc = chunkFor(N, (s.Hin << (s.up ?? 0)) * (s.Win << (s.up ?? 0))); dwMax = Math.max(dwMax, convDwParts({ ...s, N }, pc).n); return { ...s, N, pc }; };
    this.DUMMY = f(16);
    this.PRM = f(this.nParams);
    if (train) this.GRD = f(this.nParams);
    if (train && optim) {          // AdamW state, the EMA of the parameters and the clip's norm buffers (adamStep, recordEma)
      this.AM = f(this.nParams); this.AV = f(this.nParams); this.EMA = f(this.nParams);
      this.NPART = 256; this.PARTN = f(this.NPART); this.NRM = f(1);
    }
    this.LOSS = f(4096);          // one slot per micro-batch of the steps between readbacks
    this.TEMB = f(N * TDIM); this.WY = f(N * (nclass + 1));
    const fwd = [], bwd = [];     // closures recording each op's forward and (run in reverse) backward
    const grads = [];             // gradient buffers to clear before a backward
    const off = this.off;
    const mm = (A, B, C, o) => this.op("mm", [A, B, C], { M: o.M, N: o.N, K: o.K, kChunk: o.K, aOff: o.aOff ?? 0, aRS: o.aRS, aCS: o.aCS, bOff: o.bOff ?? 0, bRS: o.bRS, bCS: o.bCS,
      cOff: o.cOff ?? 0, cRS: o.cRS, cCS: o.cCS, cZS: 0, acc: o.acc ?? 0, alpha: 1 }, [Math.ceil(o.N / 64), Math.ceil(o.M / 64), 1]);
    const gnStats = (X, C, HW, G, name) => this.op("gn_stats", [X, this.PRM, G], { N, C, HW, cpg: C / GROUPS, gOff: off[`${name}.weight`], eps: GN_EPS }, N * GROUPS);
    const gnBack = (X, G, DA, DX, C, HW, name, actv, accDx) => {
      const v = { N, C, HW, cpg: C / GROUPS, gOff: off[`${name}.weight`], act: actv };
      this.op("gn_bwd_red", [X, G, DA, this.GP], v, N * GROUPS);
      this.op("gn_bwd_dx", [X, G, DA, this.GP, this.PRM, DX], { ...v, acc: accDx }, g256(N * C * HW));
      this.op("gn_pgrad", [this.GP, this.GRD], { N, C, gOff: off[`${name}.weight`], acc: 1 }, g256(C));
    };
    const dw = (d, X, GNS, DY) => recordConvDw(this, { ...d, acc: 1 }, { X, GNS, DY, PART: this.DWP, GRD: this.GRD }, d.pc);

    // ---- time / class embedding: E = silu(t2(silu(t1(temb))) + w @ cls) ----------------------------
    const A1P = f(N * EMB), A1 = f(N * EMB), PRE = f(N * EMB), E = f(N * EMB), DE = f(N * EMB);
    this.E = E;
    fwd.push(() => {
      mm(this.TEMB, this.PRM, A1P, { M: N, N: EMB, K: TDIM, aRS: TDIM, aCS: 1, bOff: off["t1.weight"], bRS: 1, bCS: TDIM, cRS: EMB, cCS: 1 });
      this.op("bias_add", [this.PRM, A1P], { R: N, C: EMB, bOff: off["t1.bias"] }, g256(N * EMB));
      this.op("silu_f", [A1P, A1], { n: N * EMB }, g256(N * EMB));
      mm(A1, this.PRM, PRE, { M: N, N: EMB, K: EMB, aRS: EMB, aCS: 1, bOff: off["t2.weight"], bRS: 1, bCS: EMB, cRS: EMB, cCS: 1 });
      this.op("bias_add", [this.PRM, PRE], { R: N, C: EMB, bOff: off["t2.bias"] }, g256(N * EMB));
      mm(this.WY, this.PRM, PRE, { M: N, N: EMB, K: nclass + 1, aRS: nclass + 1, aCS: 1, bOff: off["cls.weight"], bRS: EMB, bCS: 1, cRS: EMB, cCS: 1, acc: 1 });
      this.op("silu_f", [PRE, E], { n: N * EMB }, g256(N * EMB));
    });
    if (train) {
      const DPRE = f(N * EMB), DA1 = f(N * EMB), DA1P = f(N * EMB);
      grads.push(DE);
      this.embBackward = () => {
        this.op("silu_bwd", [PRE, DE, DPRE], { n: N * EMB, acc: 0 }, g256(N * EMB));
        mm(this.WY, DPRE, this.GRD, { M: nclass + 1, N: EMB, K: N, aRS: 1, aCS: nclass + 1, bRS: EMB, bCS: 1, cOff: off["cls.weight"], cRS: EMB, cCS: 1, acc: 1 });
        mm(DPRE, A1, this.GRD, { M: EMB, N: EMB, K: N, aRS: 1, aCS: EMB, bRS: EMB, bCS: 1, cOff: off["t2.weight"], cRS: EMB, cCS: 1, acc: 1 });
        this.op("colsum_g", [DPRE, this.GRD], { R: N, C: EMB, gOff: off["t2.bias"], acc: 1 }, g256(EMB));
        mm(DPRE, this.PRM, DA1, { M: N, N: EMB, K: EMB, aRS: EMB, aCS: 1, bOff: off["t2.weight"], bRS: EMB, bCS: 1, cRS: EMB, cCS: 1 });
        this.op("silu_bwd", [A1P, DA1, DA1P], { n: N * EMB, acc: 0 }, g256(N * EMB));
        mm(DA1P, this.TEMB, this.GRD, { M: EMB, N: TDIM, K: N, aRS: 1, aCS: EMB, bRS: TDIM, bCS: 1, cOff: off["t1.weight"], cRS: TDIM, cCS: 1, acc: 1 });
        this.op("colsum_g", [DA1P, this.GRD], { R: N, C: EMB, gOff: off["t1.bias"], acc: 1 }, g256(EMB));
      };
    }

    // ---- graph over layout() ------------------------------------------------------------------------
    this.X = f(N * 3 * res * res);
    let cur = { buf: this.X, c: 3, r: res, grad: null };
    const skips = {};
    const lens = {};
    for (const [kind, name, cin, cout] of layout()) {
      if (kind === "skip") { skips[name] = cur; continue; }
      if (cur.c !== cin && kind !== "upcat") throw new Error(`${name}: expects ${cin} channels, has ${cur.c}`);
      const x = cur, r = x.r, HW = r * r;
      if (kind === "conv_in") {
        const y = act(cout, r), d = dwc({ K: 3, Cin: cin, Hin: r, Win: r, Cout: cout, wOff: off[`${name}.weight`], hasB: 1, xf: 0, up: 0 });
        fwd.push(() => recordConv(this, { ...d, acc: 0 }, { X: x.buf, PRM: this.PRM, GNS: this.DUMMY, R: this.DUMMY, Y: y.buf }));
        bwd.push(() => dw(d, x.buf, this.DUMMY, y.grad));
        cur = y;
      } else if (kind === "res") {
        const H1 = act(cout, r), OUT = act(cout, r), G1 = gns(cin), G2 = gns(cout), GF = f(2 * N * cout), EO = f(N * 2 * cout), DEO = f(N * 2 * cout);
        const s1 = dwc({ K: 3, Cin: cin, Hin: r, Win: r, Cout: cout, wOff: off[`${name}.c1.weight`], hasB: 1, xf: 1, up: 0 });
        const s2 = dwc({ K: 3, Cin: cout, Hin: r, Win: r, Cout: cout, wOff: off[`${name}.c2.weight`], hasB: 1, xf: 1, up: 0 });
        const ss = cin !== cout ? dwc({ K: 1, Cin: cin, Hin: r, Win: r, Cout: cout, wOff: off[`${name}.skip.weight`], hasB: 1, xf: 0, up: 0 }) : null;
        fwd.push(() => {
          gnStats(x.buf, cin, HW, G1, `${name}.n1`);
          recordConv(this, { ...s1, acc: 0 }, { X: x.buf, PRM: this.PRM, GNS: G1, R: this.DUMMY, Y: H1.buf });
          mm(E, this.PRM, EO, { M: N, N: 2 * cout, K: EMB, aRS: EMB, aCS: 1, bOff: off[`${name}.emb.weight`], bRS: 1, bCS: EMB, cRS: 2 * cout, cCS: 1 });
          this.op("bias_add", [this.PRM, EO], { R: N, C: 2 * cout, bOff: off[`${name}.emb.bias`] }, g256(N * 2 * cout));
          gnStats(H1.buf, cout, HW, G2, `${name}.n2`);
          this.op("film", [G2, EO, GF], { N, C: cout }, g256(N * cout));
          if (ss) {
            recordConv(this, { ...ss, acc: 0 }, { X: x.buf, PRM: this.PRM, GNS: this.DUMMY, R: this.DUMMY, Y: OUT.buf });
            recordConv(this, { ...s2, acc: 1 }, { X: H1.buf, PRM: this.PRM, GNS: GF, R: this.DUMMY, Y: OUT.buf });
          } else {
            recordConv(this, { ...s2, res: 1, rShift: 0, acc: 0 }, { X: H1.buf, PRM: this.PRM, GNS: GF, R: x.buf, Y: OUT.buf });
          }
        });
        if (train) bwd.push(() => {
          const S1 = this.S1, S2 = this.S2;
          if (ss) { dw(ss, x.buf, this.DUMMY, OUT.grad); recordConvDx(this, { ...ss, acc: 1 }, { DY: OUT.grad, PRM: this.PRM, DX: x.grad }); }
          else this.op("copy", [OUT.grad, x.grad], { n: N * cin * HW, acc: 1 }, g256(N * cin * HW));
          dw(s2, H1.buf, GF, OUT.grad);
          recordConvDx(this, { ...s2, acc: 0 }, { DY: OUT.grad, PRM: this.PRM, DX: S1 });                 // grad w.r.t. silu(z')
          this.op("film_bwd", [H1.buf, G2, GF, EO, S1, S2, DEO], { N, C: cout, HW }, N * cout);           // S2 = dz (plain GN output)
          gnBack(H1.buf, G2, S2, S1, cout, HW, `${name}.n2`, 0, 0);                                        // S1 = dH1
          dw(s1, x.buf, G1, S1);
          recordConvDx(this, { ...s1, acc: 0 }, { DY: S1, PRM: this.PRM, DX: S2 });
          gnBack(x.buf, G1, S2, x.grad, cin, HW, `${name}.n1`, 1, 1);
          // emb Linear backward
          mm(DEO, E, this.GRD, { M: 2 * cout, N: EMB, K: N, aRS: 1, aCS: 2 * cout, bRS: EMB, bCS: 1, cOff: off[`${name}.emb.weight`], cRS: EMB, cCS: 1, acc: 1 });
          this.op("colsum_g", [DEO, this.GRD], { R: N, C: 2 * cout, gOff: off[`${name}.emb.bias`], acc: 1 }, g256(2 * cout));
          mm(DEO, this.PRM, DE, { M: N, N: EMB, K: 2 * cout, aRS: 2 * cout, aCS: 1, bOff: off[`${name}.emb.weight`], bRS: EMB, bCS: 1, cRS: EMB, cCS: 1, acc: 1 });
        });
        cur = OUT;
      } else if (kind === "attn") {
        const c = cout;
        if (c !== CH[3]) throw new Error("attention kernels are compiled for 256 channels");
        const R = N * HW, NH = c / HEAD_DIM;
        if (!lens[HW]) lens[HW] = this.buf("lens", N, new Uint32Array(N).fill(HW));
        const LENS = lens[HW];
        const G = gns(c), QKVc = act(3 * c, r), OUT = act(c, r), ONC = act(c, r);
        const QR = f(R * 2 * c), QKV = f(R * 3 * c), O = f(R * c), LSE = f(R * NH);
        const sq = dwc({ K: 1, Cin: c, Hin: r, Win: r, Cout: 3 * c, wOff: off[`${name}.qkv.weight`], hasB: 1, xf: 2, up: 0 });
        const sp = dwc({ K: 1, Cin: c, Hin: r, Win: r, Cout: c, wOff: off[`${name}.proj.weight`], hasB: 1, xf: 0, up: 0 });
        fwd.push(() => {
          gnStats(x.buf, c, HW, G, `${name}.norm`);
          recordConv(this, { ...sq, acc: 0 }, { X: x.buf, PRM: this.PRM, GNS: G, R: this.DUMMY, Y: QKVc.buf });
          this.op("to_tok", [QKVc.buf, QR], { N, C: 2 * c, HW, Cx: 3 * c, cxOff: 0, ld: 2 * c, colOff: 0, acc: 0 }, g256(N * 2 * c * HW));
          this.op("to_tok", [QKVc.buf, QKV], { N, C: 3 * c, HW, Cx: 3 * c, cxOff: 0, ld: 3 * c, colOff: 0, acc: 0 }, g256(N * 3 * c * HW));
          this.op("attn", [QR, QKV, LENS, O, LSE], { R, S: HW, isLocal: 0, win: 0 }, R * NH);
          this.op("from_tok", [O, ONC.buf], { N, C: c, HW, Cy: c, cyOff: 0, ld: c, colOff: 0, acc: 0 }, g256(N * c * HW));
          recordConv(this, { ...sp, res: 1, rShift: 0, acc: 0 }, { X: ONC.buf, PRM: this.PRM, GNS: this.DUMMY, R: x.buf, Y: OUT.buf });
        });
        if (train) {
          const DO = f(R * c), DQR = f(R * 2 * c), DD = f(R * NH), DQKV = f(R * 3 * c);
          bwd.push(() => {
            const S1 = this.S1, S2 = this.S2;
            dw(sp, ONC.buf, this.DUMMY, OUT.grad);
            recordConvDx(this, { ...sp, acc: 0 }, { DY: OUT.grad, PRM: this.PRM, DX: S1 });
            this.op("copy", [OUT.grad, x.grad], { n: N * c * HW, acc: 1 }, g256(N * c * HW));
            this.op("to_tok", [S1, DO], { N, C: c, HW, Cx: c, cxOff: 0, ld: c, colOff: 0, acc: 0 }, g256(N * c * HW));
            this.op("attn_bq", [QR, QKV, LENS, LSE, DO, O, DQR, DD], { R, S: HW, isLocal: 0, win: 0 }, R * NH);
            this.op("attn_bkv", [QR, QKV, LENS, LSE, DO, DD, DQR, DQKV], { R, S: HW, isLocal: 0, win: 0 }, R * NH);
            this.op("from_tok", [DQR, S2], { N, C: 2 * c, HW, Cy: 3 * c, cyOff: 0, ld: 2 * c, colOff: 0, acc: 0 }, g256(N * 2 * c * HW));
            this.op("from_tok", [DQKV, S2], { N, C: c, HW, Cy: 3 * c, cyOff: 2 * c, ld: 3 * c, colOff: 2 * c, acc: 0 }, g256(N * c * HW));
            dw(sq, x.buf, G, S2);
            recordConvDx(this, { ...sq, acc: 0 }, { DY: S2, PRM: this.PRM, DX: S1 });
            gnBack(x.buf, G, S1, x.grad, c, HW, `${name}.norm`, 0, 1);
          });
        }
        cur = OUT;
      } else if (kind === "down") {
        const y = act(cout, r / 2), s = { N, Cin: cin, Hin: r, Win: r, Cout: cout, wOff: off[`${name}.weight`], hasB: 1 };
        fwd.push(() => recordConv3s2(this, { ...s, acc: 0 }, { X: x.buf, PRM: this.PRM, Y: y.buf }));
        if (train) bwd.push(() => {
          recordConv3s2Dw(this, { ...s, acc: 1 }, { X: x.buf, DY: y.grad, GRD: this.GRD });
          recordConv3s2Dx(this, { ...s, acc: 1 }, { DY: y.grad, PRM: this.PRM, DX: x.grad });
        });
        cur = y;
      } else if (kind === "upcat") {
        const s = skips[name], c1 = x.c, c2 = s.c, sh = Math.log2(s.r / x.r);
        if (!Number.isInteger(sh)) throw new Error("upcat: resolutions are not a power-of-two ratio");
        const y = act(c1 + c2, s.r);
        fwd.push(() => this.op("cat_up", [x.buf, s.buf, y.buf], { N, C1: c1, C2: c2, Ho: s.r, Wo: s.r, sh }, g256(N * (c1 + c2) * s.r * s.r)));
        if (train) bwd.push(() => {
          this.op("cat_bwd_a", [y.grad, x.grad], { N, C1: c1, C2: c2, Ho: s.r, Wo: s.r, sh, acc: 1 }, g256(N * c1 * x.r * x.r));
          this.op("cat_bwd_b", [y.grad, s.grad], { N, C1: c1, C2: c2, Ho: s.r, Wo: s.r, acc: 1 }, g256(N * c2 * s.r * s.r));
        });
        cur = y;
      } else if (kind === "out") {
        const G = gns(cin), V = act(cout, r);
        const d = dwc({ K: 3, Cin: cin, Hin: r, Win: r, Cout: cout, wOff: off["conv_out.weight"], hasB: 1, xf: 1, up: 0 });
        fwd.push(() => {
          gnStats(x.buf, cin, HW, G, "n_out");
          recordConv(this, { ...d, acc: 0 }, { X: x.buf, PRM: this.PRM, GNS: G, R: this.DUMMY, Y: V.buf });
        });
        if (train) bwd.push(() => {
          dw(d, x.buf, G, V.grad);
          recordConvDx(this, { ...d, acc: 0 }, { DY: V.grad, PRM: this.PRM, DX: this.S1 });
          gnBack(x.buf, G, this.S1, x.grad, cin, HW, "n_out", 1, 1);
        });
        cur = V;
      } else throw new Error(`unknown kind ${kind}`);
    }
    this.out = cur;                       // { buf, grad, c: 3, r: res }
    this.outN = N * 3 * res * res;
    this.T = f(this.outN);
    this.PL = f(g256(this.outN));
    this.DWP = f(dwMax);
    this.GP = f(2 * N * maxC);
    if (train) {
      this.S1 = f(maxG); this.S2 = f(maxG);
      // every activation's gradient buffer (the objects above hold them): clear them all before a backward
      for (const o of this.allActs) grads.push(o.grad);
    }
    this.fwdOps = fwd; this.bwdOps = bwd; this.gradBufs = grads;
  }

  // ---- data movement ------------------------------------------------------------------------------
  setParams(p) {
    if (p.length !== this.nParams) throw new Error(`params: ${p.length}, layout ${this.nParams}`);
    this.device.queue.writeBuffer(this.PRM, 0, p);
  }
  // x [N,3,res,res], temb [N,128] (sinusoidal embedding of t), w [N, nclass+1] (conditioning weights over the class rows)
  loadBatch({ x, temb, w, target }) {
    const q = this.device.queue;
    q.writeBuffer(this.X, 0, x); q.writeBuffer(this.TEMB, 0, temb); q.writeBuffer(this.WY, 0, w);
    if (target) q.writeBuffer(this.T, 0, target);
  }
  zeroGrad() { this.clear(this.GRD); }

  // ---- recording ----------------------------------------------------------------------------------
  recordForward() { for (const f of this.fwdOps) f(); }
  // loss = inv * sum (v - T)^2 into LOSS[slot]; the output gradient 2 inv (v - T). inv = 1 / (values in the full batch).
  recordLoss({ inv, slot = 0 }) {
    const nw = g256(this.outN);
    this.op("mse_loss", [this.out.buf, this.T, this.out.grad, this.PL], { n: this.outN, inv }, nw);
    this.op("psum", [this.PL, this.LOSS], { n: nw, slot, scale: inv }, 1);
  }
  clearGrads() { for (const g of this.gradBufs) this.clear(g); }
  // The backward from the output gradient the loss left in out.grad (clearGrads() and recordLoss() come first).
  recordBackward() {
    for (let i = this.bwdOps.length - 1; i >= 0; i--) this.bwdOps[i]();
    this.embBackward();
  }
  // One micro-batch: forward, loss, backward, accumulated into GRD (call zeroGrad() first for a step).
  recordAccumulate({ inv, slot = 0 }) {
    this.recordForward();
    this.clearGrads();
    this.recordLoss({ inv, slot });
    this.recordBackward();
  }

  // AdamW with global grad-norm clipping on GRD (the kit's sqsum, norm, adamw_seg). step counts from 1. cls.weight (the class-embedding rows)
  // takes lrEmb, every other parameter lr; lrEmb == lr gives the same update as one plain adamw over everything.
  adamStep({ lr, lrEmb = lr, step, wd = 0, b1 = 0.9, b2 = 0.99, eps = 1e-8, clip = 1.0 }) {
    const n = this.nParams, lo = this.off["cls.weight"], hi = lo + (this.nclass + 1) * EMB;
    this.op("sqsum", [this.GRD, this.PARTN], { n }, this.NPART);
    this.op("norm", [this.PARTN, this.NRM], { n: this.NPART }, 1);
    for (const [a, b, r] of [[0, lo, lr], [lo, hi, lrEmb], [hi, n, lr]]) {
      if (b <= a) continue;
      this.op("adamw_seg", [this.PRM, this.GRD, this.AM, this.AV, this.NRM], { n, lo: a, hi: b, lr: r, wd, b1, b2, eps,
        bc1: 1 - b1 ** step, bc2s: Math.sqrt(1 - b2 ** step), clip }, Math.ceil(n / 256));
    }
  }
  // EMA = d EMA + (1 - d) PRM with d = min(max, (1 + s) / (10 + s)), s the 0-based step (train/tagtrain.py)
  static emaDecay(step, max = 0.999) { return Math.min(max, (1 + step) / (10 + step)); }
  recordEma(d) { this.op("ema", [this.PRM, this.EMA], { n: this.nParams, d }, Math.ceil(this.nParams / 256)); }

  async readOutput() { return this.read(this.out.buf); }
  async readLoss(slot = 0) { return (await this.read(this.LOSS))[slot]; }
  async readGrads() { return unpack(await this.read(this.GRD, this.nParams), this.nclass); }
}
