// MPDisc (wgsl-image-diffusion/train/upsample.py's magnitude-preserving discriminator) on a SpecRunner, built from the
// webgpu-kit's train/mpgan.js kernels and train/conv.js's 3x3 / 1x1 convolutions (xf 0, no bias). Everything f32.
//   x -> *2 -> MPConv 1x1 3->c0; per level i (log2(res / 4) of them): x = mp_sum(x, c2(lrelu(c1(lrelu(x)))), t 0.3),
//   x = MPConv 1x1 c_i -> c_i+1 of 2 * avgpool2(x); then MPConv 4x4 valid on the 4x4 map (a dense layer), lrelu,
//   MPConv 1x1 c -> 1 (dense), times the scalar gain. The level count follows the input size; chans has levels + 1 entries
//   (default: upsample.py's (32, 64, 128, 256, 256, 256, 256) cut to that length: 256x256 takes all seven).
//
// Parameters: one flat f32 vector W (mpdiscLayout offsets, run/mpdisc_ref.py's layout): each conv's stored weight as the
// kit holds it, [Cin][K][K][Cout], in the order inp, (b{i}.c1, b{i}.c2, t{i}) per level, vec, out, then the gain. Four
// same-shaped buffers, indexed alike (see the kit's mpgan.js): W stored, EFF effective (mpw_fwd of W; what the convs read),
// GE dL/dEFF (what the weight-gradient kernels accumulate into; zeroed per step), GRD dL/dW (mpw_bwd of GE, plus the gain).
//
//   const D = new MPDisc(rn, { N, res, chans, params });   // rn compiled with mpganKernels() + convKernels() + the kit's
//                                                          // sumz, sqsum, norm, adamw; params: Float32Array (or setParams later)
//   D.recordEff();                                          // after W changed (once per step)
//   D.recordForward({ X, eff: false });                     // D.logits[n] (or opts.OUT)
//   D.recordBackward({ DL, dX, accX, dw });                 // from dL/dlogits in DL: dX [+]= dL/dX; dw: weight gradients into GE
//   D.zeroGrad(); ...backwards...; D.recordGradW(); D.recordAdam({ lr, step }); D.recordRenorm();
// A backward needs the activations of the latest forward; it does not overwrite them, so several backwards (and the
// dX-only one the generator's loss uses, dw: false) can follow one forward.
import { convDwParts, recordConv, recordConvDx, recordConvDw } from "./webgpu-kit/train/conv.js";
import { mpganKernels, recordMpwFwd, recordMpwBwd, recordMpwRenorm, recordMpLrelu, recordMpLreluDx, recordMpSum, recordMpSumDx,
  recordMpScale, recordMpPool2, recordMpPool2Dx, recordMpdFwd, recordMpdDx, recordMpdDw, recordMpGain, recordMpGainBwd } from "./webgpu-kit/train/mpgan.js";

export { mpganKernels };
export const FULL_CHANS = [32, 64, 128, 256, 256, 256, 256];

export function mpdiscChans(res, chans = null) {
  const lv = Math.round(Math.log2(res / 4));
  if (!(lv >= 1) || 4 * 2 ** lv !== res) throw new Error(`mpdisc: input size ${res} is not 4 * 2^k`);
  const c = chans ? Array.from(chans) : FULL_CHANS.slice(0, lv + 1);
  if (c.length !== lv + 1) throw new Error(`mpdisc: size ${res} has ${lv} levels and needs ${lv + 1} channel entries, got ${c.length}`);
  return c;
}

// { layers: [{ name, Cin, K, Cout, H (the conv's input size), wOff, nel }], gainOff, n (parameters, the gain included), levels, chans }
export function mpdiscLayout(res, chans = null) {
  const ch = mpdiscChans(res, chans), lv = ch.length - 1, layers = [];
  const add = (name, Cin, K, Cout, H) => layers.push({ name, Cin, K, Cout, H, nel: Cin * K * K, wOff: 0 });
  add("inp", 3, 1, ch[0], res);
  for (let i = 0; i < lv; i++) {
    add(`b${i}.c1`, ch[i], 3, ch[i], res >> i); add(`b${i}.c2`, ch[i], 3, ch[i], res >> i);
    add(`t${i}`, ch[i], 1, ch[i + 1], res >> (i + 1));
  }
  add("vec", ch[lv], 4, ch[lv], 4); add("out", ch[lv], 1, 1, 1);
  let off = 0;
  for (const l of layers) { l.wOff = off; off += l.nel * l.Cout; }
  return { layers, gainOff: off, n: off + 1, levels: lv, chans: ch, res, byName: Object.fromEntries(layers.map((l) => [l.name, l])) };
}

// Dw pixel chunk: a power of two >= 256 that keeps the number of weight-gradient slices Z (N x chunks) <= 256 (as convnet.js).
function chunkFor(N, HW) {
  let c = 256;
  while (N * Math.ceil(HW / c) > 256) c *= 2;
  return c;
}

export class MPDisc {
  constructor(rn, { N, res, chans = null, params = null }) {
    this.rn = rn; this.N = N; this.res = res;
    const lay = this.lay = mpdiscLayout(res, chans);
    const { layers, levels: lv, chans: ch } = lay, n = this.nParams = lay.n;
    const f = (k, label) => rn.buf(label, k);
    if (params && params.length !== n) throw new Error(`mpdisc params: ${params.length} floats, layout ${n}`);
    this.W = rn.buf("d.w", n, params); this.EFF = f(n, "d.eff"); this.GE = f(n, "d.ge"); this.GRD = f(n, "d.grd");
    this.AM = f(n, "d.am"); this.AV = f(n, "d.av");
    this.NPART = 256; this.PARTN = f(256, "d.partn"); this.NRM = f(1, "d.nrm"); this.DUMMY = f(16, "d.dummy");
    this.logits = f(N, "d.logits");
    this.xin = f(N * 3 * res * res, "d.xin");
    // forward activations kept for the backward: x_i, then per level a1 = lrelu(x_i), z1 = c1(a1), a2 = lrelu(z1), p = pooled mp_sum
    this.xs = [f(N * ch[0] * res * res, "d.x0")];
    this.lv = [];
    let H = res, maxN = 0, maxP = 0, dw = 0;
    const pcs = {};
    for (const l of layers) {
      if (l.K === 4 || l.name === "out") continue;
      pcs[l.name] = chunkFor(N, l.H * l.H);
      dw = Math.max(dw, convDwParts({ K: l.K, N, Cin: l.Cin, Hin: l.H, Win: l.H, Cout: l.Cout, hasB: 0 }, pcs[l.name]).n);
    }
    this.pcs = pcs;
    for (let i = 0; i < lv; i++) {
      const c = ch[i], n1 = N * c * H * H, Hh = H >> 1;
      maxN = Math.max(maxN, n1); maxP = Math.max(maxP, N * c * (H >> 1) * (H >> 1));
      this.lv.push({ H, c, n: n1, a1: f(n1, "d.a1"), z1: f(n1, "d.z1"), a2: f(n1, "d.a2"), p: f(N * c * Hh * Hh, "d.p") });
      H = Hh;
      this.xs.push(f(N * ch[i + 1] * H * H, "d.x"));
    }
    this.Z2 = f(maxN, "d.z2"); this.S = f(maxN, "d.s");                 // forward scratch: never read by a backward
    const c = ch[lv];
    this.zv = f(N * c, "d.zv"); this.hv = f(N * c, "d.hv"); this.zo = f(N, "d.zo");
    // backward
    this.PART = f(Math.max(dw, 16), "d.part");
    this.DXB = [f(maxN, "d.dx0"), f(maxN, "d.dx1")];                    // gradient of x_j in DXB[j % 2]
    this.SA = f(maxN, "d.sa"); this.SB = f(maxN, "d.sb");
    this.DP = f(maxP, "d.dp");
    this.dzo = f(N, "d.dzo"); this.dhv = f(N * c, "d.dhv"); this.dzv = f(N * c, "d.dzv");
    this.dxin = f(N * 3 * res * res, "d.dxin");
  }

  setParams(p) {
    if (p.length !== this.nParams) throw new Error(`mpdisc params: ${p.length} floats, layout ${this.nParams}`);
    this.rn.device.queue.writeBuffer(this.W, 0, p);
  }

  #cv(l) { return { K: l.K, N: this.N, Cin: l.Cin, Hin: l.H, Win: l.H, Cout: l.Cout, wOff: l.wOff, hasB: 0, xf: 0, up: 0 }; }
  #fwd(l, X, Y) { recordConv(this.rn, { ...this.#cv(l), res: 0, acc: 0 }, { X, PRM: this.EFF, GNS: this.DUMMY, R: this.DUMMY, Y }); }
  #dx(l, DY, DX) { recordConvDx(this.rn, { ...this.#cv(l), acc: 0 }, { DY, PRM: this.EFF, DX }); }
  #dw(l, X, DY) { recordConvDw(this.rn, { ...this.#cv(l), acc: 1 }, { X, GNS: this.DUMMY, DY, PART: this.PART, GRD: this.GE }, this.pcs[l.name]); }
  #mp(l) { return { Cin: l.Cin, K: l.K, Cout: l.Cout, wOff: l.wOff }; }

  // EFF = effective (centred, normalised, 1 / sqrt(fan-in)) weights of W, for every conv
  recordEff() { for (const l of this.lay.layers) recordMpwFwd(this.rn, this.#mp(l), { W: this.W, EFF: this.EFF }); }

  // OUT[n] = D(X[n]) for X [N, 3, res, res]; keeps the activations of this forward. eff: recompute EFF first.
  recordForward({ X, OUT = this.logits, eff = true }) {
    const rn = this.rn, N = this.N, { layers, levels: lv, chans: ch } = this.lay, L = this.lay.byName;
    if (eff) this.recordEff();
    recordMpScale(rn, N * 3 * this.res * this.res, { X, Y: this.xin }, 2);
    this.#fwd(L.inp, this.xin, this.xs[0]);
    for (let i = 0; i < lv; i++) {
      const a = this.lv[i], c = ch[i], H = a.H;
      recordMpLrelu(rn, a.n, { X: this.xs[i], Y: a.a1 });
      this.#fwd(L[`b${i}.c1`], a.a1, a.z1);
      recordMpLrelu(rn, a.n, { X: a.z1, Y: a.a2 });
      this.#fwd(L[`b${i}.c2`], a.a2, this.Z2);
      recordMpSum(rn, a.n, { A: this.xs[i], B: this.Z2, Y: this.S });
      recordMpPool2(rn, { N, C: c, Hin: H, Win: H }, { X: this.S, Y: a.p });
      this.#fwd(L[`t${i}`], a.p, this.xs[i + 1]);
    }
    const c = ch[lv], vec = L.vec, out = L.out;
    recordMpdFwd(rn, { B: N, Kin: vec.nel, Cout: c, wOff: vec.wOff }, { X: this.xs[lv], EFF: this.EFF, Y: this.zv });
    recordMpLrelu(rn, N * c, { X: this.zv, Y: this.hv });
    recordMpdFwd(rn, { B: N, Kin: c, Cout: 1, wOff: out.wOff }, { X: this.hv, EFF: this.EFF, Y: this.zo });
    recordMpGain(rn, { n: N, gOff: this.lay.gainOff }, { X: this.zo, PRM: this.W, Y: OUT });
    void layers;
  }

  // DL = dL/dlogits [N]. dX (a buffer, or null): dX [+]= dL/dX when accX else = ; dw: weight gradients into GE and the gain's
  // into GRD (accumulating, so call zeroGrad() first); without dw only the input gradient is computed (the gain's gradient
  // then lands in GE's unused gain slot). Needs the forward's activations (recordForward just before, or since).
  recordBackward({ DL, dX = null, accX = 0, dw = true }) {
    const rn = this.rn, N = this.N, { levels: lv, chans: ch, gainOff } = this.lay, L = this.lay.byName;
    const c = ch[lv], vec = L.vec, out = L.out;
    recordMpGainBwd(rn, { n: N, gOff: gainOff, accX: 0, accG: 1 }, { X: this.zo, DY: DL, PRM: this.W, DX: this.dzo, GRD: dw ? this.GRD : this.GE });
    if (dw) recordMpdDw(rn, { B: N, Kin: c, Cout: 1, wOff: out.wOff }, { X: this.hv, DY: this.dzo, GE: this.GE });
    recordMpdDx(rn, { B: N, Kin: c, Cout: 1, wOff: out.wOff }, { DY: this.dzo, EFF: this.EFF, DX: this.dhv });
    recordMpLreluDx(rn, N * c, { X: this.zv, DY: this.dhv, DX: this.dzv });
    if (dw) recordMpdDw(rn, { B: N, Kin: vec.nel, Cout: c, wOff: vec.wOff }, { X: this.xs[lv], DY: this.dzv, GE: this.GE });
    recordMpdDx(rn, { B: N, Kin: vec.nel, Cout: c, wOff: vec.wOff }, { DY: this.dzv, EFF: this.EFF, DX: this.DXB[lv % 2] });
    for (let i = lv - 1; i >= 0; i--) {
      const a = this.lv[i], ci = ch[i], H = a.H, dxo = this.DXB[(i + 1) % 2], dxi = this.DXB[i % 2];
      const t = L[`t${i}`], c1 = L[`b${i}.c1`], c2 = L[`b${i}.c2`];
      if (dw) this.#dw(t, a.p, dxo);
      this.#dx(t, dxo, this.DP);
      recordMpPool2Dx(rn, { N, C: ci, Hin: H, Win: H }, { DY: this.DP, DX: this.SA });
      recordMpSumDx(rn, a.n, { DY: this.SA, DA: dxi, DB: this.SB });          // SA dead after; SB = d z2
      if (dw) this.#dw(c2, a.a2, this.SB);
      this.#dx(c2, this.SB, this.SA);                                          // SA = d a2
      recordMpLreluDx(rn, a.n, { X: a.z1, DY: this.SA, DX: this.SB });         // SB = d z1
      if (dw) this.#dw(c1, a.a1, this.SB);
      this.#dx(c1, this.SB, this.SA);                                          // SA = d a1
      recordMpLreluDx(rn, a.n, { X: this.xs[i], DY: this.SA, DX: dxi }, 1);    // joins the residual stream's gradient
    }
    if (dw) this.#dw(L.inp, this.xin, this.DXB[0]);
    if (dX) {
      this.#dx(L.inp, this.DXB[0], this.dxin);
      recordMpScale(rn, N * 3 * this.res * this.res, { X: this.dxin, Y: dX }, 2, accX);
    }
  }

  // ---- optimizer ----------------------------------------------------------------------------------
  zeroGrad() { this.rn.clear(this.GE); this.rn.clear(this.GRD); }
  // dL/dW of the convs from the accumulated dL/dEFF (the gain's gradient is already in GRD)
  recordGradW() { for (const l of this.lay.layers) recordMpwBwd(this.rn, { ...this.#mp(l), acc: 0 }, { W: this.W, GE: this.GE, GRD: this.GRD }); }
  // Adam after the global gradient-norm clip, as torch.optim.Adam + clip_grad_norm_ (the kit's adamw, wd 0). step counts from 1.
  recordAdam({ lr, step, b1 = 0, b2 = 0.99, eps = 1e-8, clip = 1.0 }) {
    const rn = this.rn, n = this.nParams;
    rn.op("sqsum", [this.GRD, this.PARTN], { n }, this.NPART);
    rn.op("norm", [this.PARTN, this.NRM], { n: this.NPART }, 1);
    rn.op("adamw", [this.W, this.GRD, this.AM, this.AV, this.NRM], { n, headOff: n, lr, lrHead: lr, wd: 0, b1, b2, eps,
      bc1: 1 - b1 ** step, bc2s: Math.sqrt(1 - b2 ** step), clip }, Math.ceil(n / 256));
  }
  // forced post-update normalisation of every conv's stored weight (not the gain)
  recordRenorm() { for (const l of this.lay.layers) recordMpwRenorm(this.rn, this.#mp(l), { W: this.W }); }
}
