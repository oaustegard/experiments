// ConvTrainer: trains a conv net in WebGPU compute shaders from a layout list, on the webgpu-kit's
// train/conv.js, train/convnorm.js and train/kernels.js kernels. Forward with stored activations, L1 loss,
// backward through every block, GRD cleared once per step with accumulating writers (so micro-batches add),
// gradient-norm clip + Adam (the kit's adamw with wd 0) and EMA, all on the GPU.
//
// Layout list, as wgsl-image-diffusion/train/upsample.py's layout(): [kind, name, cin, cout] with kinds
//   conv_in  3x3 conv on the net input (no norm); only a weight gradient, no input gradient
//   srres    GN+SiLU conv3, GN+SiLU conv3, plus a skip (identity, or a 1x1 conv when cin != cout)
//   up       nearest 2x of the next block's input (never materialized: it is fused into that block)
//   srout    GN+SiLU conv3 to `cout` channels plus the net's image input, nearest-replicated by rShift
// Fusion: the GroupNorm (a, b) of a layer are applied by the conv that reads the stored tensor (xf 1 =
// affine + SiLU), a nearest-2x is the conv's `up` (GN stats of an upsampled tensor equal the low-res ones),
// the residual adds in the conv epilogue. The backward of a conv with `up` sums the 2x2 children itself.
//
// Parameters: one flat PRM (f32), layout from paramLayout(): conv weight as [Cin][K][K][Cout] then bias,
// GroupNorm gamma then beta, in layout order, inside a block in forward order (n1, c1, n2, c2, skip).
// Gradients: one flat GRD, same offsets.
//
// Optional LPIPS term (opts.lpips = { w, weights, layout }, training only; web/lpips.js, loaded on demand so a kit
// without train/lpips.js still runs L1-only): loss = L1 + w * mean over the batch of LPIPS(clamp(out, -1, 1), target),
// as upsample.py. Its gradient adds into the output gradient after the L1's, before the backward. LOSS holds the L1,
// LPIPS the unweighted LPIPS mean, per slot.
//
// Optional GAN term (opts.gan = { chans, params, r1_sigma }, training only; web/mpdisc.js, loaded on demand): a
// magnitude-preserving discriminator D on the net output (a 4 x 2^k image), as upsample.py with --r1-mode fd, no ADA.
// recordAccumulate({ gan }) adds gan.w * mean softplus(-D(out)) to the generator's output gradient once gan.ganOn, and
// accumulates D's gradients (this.D.GE / GRD) from mean softplus(-D(real)) + mean softplus(D(out)) [+ the finite-difference
// R1 term on a gan.doR1 step] when gan.dOn, real = the target. recordDStep() then clips, Adam-steps and renormalises D.
// GLOSS[4 slot + {0, 1, 2}] = the micro-batch means gan_g, gan_d, r1 (unweighted).

import { SpecRunner } from "./webgpu-kit/train/spec.js";
import { kernels } from "./webgpu-kit/train/kernels.js";
import { convKernels, convDwParts, recordConv, recordConvDx, recordConvDw } from "./webgpu-kit/train/conv.js";
import { convNormKernels, g256 } from "./webgpu-kit/train/convnorm.js";

export const GROUPS = 16;
export const GN_EPS = 1e-5;

// Flat parameter layout of a layout list: [{ name, offset, size, kind }], and the total size.
export function paramLayout(ops) {
  const layout = [];
  let off = 0;
  const push = (name, size, kind) => { layout.push({ name, offset: off, size, kind }); off += size; };
  const conv = (name, cin, cout, K) => { push(`${name}.w`, cin * K * K * cout, "conv_w"); push(`${name}.b`, cout, "conv_b"); };
  const gn = (name, c) => { push(`${name}.g`, c, "gn_g"); push(`${name}.b`, c, "gn_b"); };
  for (const [kind, name, cin, cout] of ops) {
    if (kind === "conv_in") conv(name, cin, cout, 3);
    else if (kind === "srres") {
      gn(`${name}.n1`, cin); conv(`${name}.c1`, cin, cout, 3);
      gn(`${name}.n2`, cout); conv(`${name}.c2`, cout, cout, 3);
      if (cin !== cout) conv(`${name}.skip`, cin, cout, 1);
    } else if (kind === "srout") { gn("n_out", cin); conv("conv_out", cin, cout, 3); }
    else if (kind !== "up") throw new Error(`paramLayout: unknown kind ${kind}`);
  }
  return { layout, n: off };
}

// Dw pixel chunk: a power of two >= 256 that keeps the number of weight-gradient slices Z (N x chunks) <= 256.
function chunkFor(N, HW) {
  let c = 256;
  while (N * Math.ceil(HW / c) > 256) c *= 2;
  return c;
}

export class ConvTrainer extends SpecRunner {
  // opts: { ops, N (images per micro-batch), res (input resolution), image: { res } (srout's residual image
  //         when the net input is not the image), train (default true: gradient buffers) }
  static async create(device, opts) {
    const t = new ConvTrainer(device, opts);
    await t.#init(opts);
    return t;
  }

  async #init({ ops, N, res, image = null, train = true, lpips = null, gan = null }) {
    const lpm = lpips && train ? await import("./lpips.js") : null;
    const mpd = gan && train ? await import("./mpdisc.js") : null;
    await this.compile({ ...convKernels(), ...convNormKernels(), ...this.#kit(), ...(lpm ? lpm.lpipsKernels() : {}), ...(mpd ? mpd.mpganKernels() : {}) });
    this.ops_ = ops; this.N = N; this.res = res; this.train = train;
    const pl = paramLayout(ops);
    this.layout = pl.layout; this.nParams = pl.n;
    this.off = Object.fromEntries(pl.layout.map((x) => [x.name, x.offset]));
    const f = (n) => this.buf("", n);
    const b0 = ops[0], cin0 = b0[2];
    this.cin0 = cin0;
    this.X = f(N * cin0 * res * res);
    this.DUMMY = f(16);
    this.PRM = f(this.nParams);
    if (train) { this.GRD = f(this.nParams); this.AM = f(this.nParams); this.AV = f(this.nParams); }
    this.EMA = f(this.nParams);
    this.LOSS = f(64);
    this.NPART = 256;
    this.PARTN = f(this.NPART);
    this.NRM = f(1);
    // forward graph
    const L = [];
    let cur = { buf: this.X, c: cin0, res }, pendingUp = 0, maxG = N * cin0 * res * res, maxC = cin0, dw = 0;
    const gns = (C) => f(2 * N * C + 2 * N * GROUPS);
    const dwNeed = (s) => { const pc = chunkFor(N, (s.Hin << (s.up ?? 0)) * (s.Win << (s.up ?? 0))); dw = Math.max(dw, convDwParts({ ...s, N }, pc).n); return pc; };
    for (const [kind, name, cin, cout] of ops) {
      if (kind === "up") { if (pendingUp) throw new Error("two up ops in a row"); pendingUp = 1; continue; }
      if (cur.c !== cin) throw new Error(`${name}: expects ${cin} channels, has ${cur.c}`);
      const up = pendingUp; pendingUp = 0;
      const hi = cur.res << up;
      maxC = Math.max(maxC, cin, cout);
      if (kind === "conv_in") {
        if (up) throw new Error("up before conv_in");
        const out = f(N * cout * hi * hi);
        const s = { K: 3, Cin: cin, Hin: hi, Win: hi, Cout: cout, wOff: this.off[`${name}.w`], hasB: 1, xf: 0, up: 0 };
        L.push({ kind, name, X: cur.buf, Y: out, s, pc: dwNeed(s) });
        maxG = Math.max(maxG, N * cout * hi * hi);
        cur = { buf: out, c: cout, res: hi };
      } else if (kind === "srres") {
        const H1 = f(N * cout * hi * hi), OUT = f(N * cout * hi * hi);
        const l = { kind, name, X: cur.buf, cin, cout, lo: cur.res, hi, up, H1, OUT, G1: gns(cin), G2: gns(cout) };
        l.s1 = { K: 3, Cin: cin, Hin: cur.res, Win: cur.res, Cout: cout, wOff: this.off[`${name}.c1.w`], hasB: 1, xf: 1, up };
        l.s2 = { K: 3, Cin: cout, Hin: hi, Win: hi, Cout: cout, wOff: this.off[`${name}.c2.w`], hasB: 1, xf: 1, up: 0 };
        if (cin !== cout) l.ss = { K: 1, Cin: cin, Hin: cur.res, Win: cur.res, Cout: cout, wOff: this.off[`${name}.skip.w`], hasB: 1, xf: 0, up };
        l.pc1 = dwNeed(l.s1); l.pc2 = dwNeed(l.s2); if (l.ss) l.pcs = dwNeed(l.ss);
        L.push(l);
        maxG = Math.max(maxG, N * cout * hi * hi, N * cin * cur.res * cur.res);
        cur = { buf: OUT, c: cout, res: hi };
      } else if (kind === "srout") {
        if (up) throw new Error("up before srout");
        const Y = f(N * cout * hi * hi);
        let imgRes = res, IMG = this.X;
        if (image) {
          imgRes = image.res;
          IMG = this.IMG = f(N * cout * imgRes * imgRes);
        } else if (b0[0] !== "conv_in" || cin0 !== cout) throw new Error("srout needs an image input: net input is not the image");
        const sh = Math.log2(hi / imgRes);
        if (!Number.isInteger(sh)) throw new Error("srout: output/image ratio is not a power of two");
        const l = { kind, name, X: cur.buf, cin, cout, hi, Y, IMG, rShift: sh, G: gns(cin) };
        l.s = { K: 3, Cin: cin, Hin: hi, Win: hi, Cout: cout, wOff: this.off["conv_out.w"], hasB: 1, xf: 1, up: 0 };
        l.pc = dwNeed(l.s);
        L.push(l);
        maxG = Math.max(maxG, N * cin * hi * hi);
        cur = { buf: Y, c: cout, res: hi };
      } else throw new Error(`unknown kind ${kind}`);
    }
    if (pendingUp) throw new Error("up with no block after it");
    this.L = L;
    this.out = cur;                     // { buf, c, res }: the net output
    this.outN = N * cur.c * cur.res * cur.res;
    maxG = Math.max(maxG, this.outN);
    this.T = f(this.outN);
    this.DWP = f(Math.max(dw, 16));
    this.GP = f(2 * N * maxC);
    this.PL = f(Math.ceil(this.outN / 256));
    if (train) {
      this.G = [f(maxG), f(maxG)];
      this.DA = f(maxG);
      this.DH = f(maxG);
    }
    if (lpm) {
      if (this.out.c !== 3) throw new Error(`lpips: the net output has ${this.out.c} channels, not an image`);
      this.lpipsW = lpips.w;
      this.lp = new lpm.Lpips(this, { N, res: this.out.res, weights: lpips.weights, layout: lpips.layout });
      this.LPLOSS = f(64);
    }
    if (mpd) {
      if (this.out.c !== 3) throw new Error(`gan: the net output has ${this.out.c} channels, not an image`);
      this.D = new mpd.MPDisc(this, { N, res: this.out.res, chans: gan.chans ?? null, params: gan.params ?? null });
      this.GLOSS = f(256);
      this.DL = f(N); this.DLR = f(N); this.DLN = f(N); this.LGR = f(N); this.LGN = f(N);
      this.XN = f(this.outN);
      this.SIGR = this.buf("", N, new Float32Array(N).fill(gan.r1_sigma ?? 0.02));
      this.r1Sigma = gan.r1_sigma ?? 0.02;
    }
  }

  #kit() {
    const k = kernels({ H: 64, NH: 2, D: 32, I: 48 });
    return { sumz: k.sumz, copy: k.copy, sqsum: k.sqsum, norm: k.norm, adamw: k.adamw };
  }

  // ---- data movement -------------------------------------------------------------------------------
  setParams(p, { ema = true } = {}) {
    if (p.length !== this.nParams) throw new Error(`params: ${p.length}, layout ${this.nParams}`);
    this.device.queue.writeBuffer(this.PRM, 0, p);
    if (ema) this.device.queue.writeBuffer(this.EMA, 0, p);
  }
  loadInput(x, image = null) {
    this.device.queue.writeBuffer(this.X, 0, x);
    if (image) this.device.queue.writeBuffer(this.IMG, 0, image);
  }
  loadTarget(t) { this.device.queue.writeBuffer(this.T, 0, t); }
  // the upstream gradient of the net output (layer checks drive the backward with it instead of a loss)
  loadDY(dy) { this.device.queue.writeBuffer(this.G[0], 0, dy); }
  zeroGrad() { this.clear(this.GRD); }

  // ---- forward -------------------------------------------------------------------------------------
  #gn(X, C, HW, G, gOff) {
    this.op("gn_stats", [X, this.PRM, G], { N: this.N, C, HW, cpg: C / GROUPS, gOff, eps: GN_EPS }, this.N * GROUPS);
  }

  recordForward() {
    const N = this.N;
    for (const l of this.L) {
      if (l.kind === "conv_in") {
        recordConv(this, { ...l.s, N, res: 0, acc: 0 }, { X: l.X, PRM: this.PRM, GNS: this.DUMMY, R: this.DUMMY, Y: l.Y });
      } else if (l.kind === "srres") {
        this.#gn(l.X, l.cin, l.lo * l.lo, l.G1, this.off[`${l.name}.n1.g`]);
        recordConv(this, { ...l.s1, N, res: 0, acc: 0 }, { X: l.X, PRM: this.PRM, GNS: l.G1, R: this.DUMMY, Y: l.H1 });
        this.#gn(l.H1, l.cout, l.hi * l.hi, l.G2, this.off[`${l.name}.n2.g`]);
        if (l.ss) {
          recordConv(this, { ...l.ss, N, res: 0, acc: 0 }, { X: l.X, PRM: this.PRM, GNS: this.DUMMY, R: this.DUMMY, Y: l.OUT });
          recordConv(this, { ...l.s2, N, res: 0, acc: 1 }, { X: l.H1, PRM: this.PRM, GNS: l.G2, R: this.DUMMY, Y: l.OUT });
        } else {
          recordConv(this, { ...l.s2, N, res: 1, rShift: l.up, acc: 0 }, { X: l.H1, PRM: this.PRM, GNS: l.G2, R: l.X, Y: l.OUT });
        }
      } else {
        this.#gn(l.X, l.cin, l.hi * l.hi, l.G, this.off["n_out.g"]);
        recordConv(this, { ...l.s, N, res: 1, rShift: l.rShift, acc: 0 }, { X: l.X, PRM: this.PRM, GNS: l.G, R: l.IMG, Y: l.Y });
      }
    }
  }

  // loss = inv * sum |Y - T| into LOSS[slot]; DY = inv * sign(Y - T) into G[0]. inv = 1 / (images in the full
  // batch * output size), so micro-batch losses and gradients add up exactly.
  recordLoss({ inv, slot = 0 }) {
    const n = this.outN, nw = Math.ceil(n / 256);
    this.op("l1_loss", [this.out.buf, this.T, this.G[0], this.PL], { n, inv }, nw);
    this.op("psum", [this.PL, this.LOSS], { n: nw, slot, scale: inv }, 1);
  }

  // LPIPS term: LPLOSS[slot] = invImg * sum_n LPIPS(clamp(out[n]), T[n]); G[0] += w * invImg * dLPIPS/dout. Needs the
  // forward and recordLoss's G[0] first. invImg = 1 / images in the full batch, as inv is for the L1.
  recordLpips({ invImg, slot = 0 }) {
    if (!this.lp) throw new Error("recordLpips: the trainer was created without opts.lpips");
    if (!(invImg > 0)) throw new Error("recordLpips: invImg (1 / images in the full batch) is required");
    this.lp.setScale(this.lpipsW * invImg);
    this.lp.recordForward({ SR: this.out.buf, T: this.T });
    this.op("psum", [this.lp.OUT, this.LPLOSS], { n: this.N, slot, scale: invImg }, 1);
    this.lp.recordBackward({ SR: this.out.buf, DSR: this.G[0], acc: 1 });
  }

  // GAN pieces of one micro-batch; g = { w, ganOn, dOn, doR1, nm (micro-batches per step), slot, r1, r1_every, seed, noiseStep }.
  // Generator side (after the forward, before the backward): G[0] += w / nm-scaled d mean softplus(-D(out)) / d out.
  recordGanG(g) {
    const D = this.D, N = this.N, o = 4 * g.slot;
    D.recordForward({ X: this.out.buf, eff: false });
    this.op("mp_softplus", [D.logits, this.GLOSS, this.DL], { n: N, sgn: 1, scale: g.w / g.nm, outIdx: o, accV: 0, accG: 0 }, 1);
    D.recordBackward({ DL: this.DL, dX: this.G[0], accX: 1, dw: false });
  }
  // Discriminator side (after the generator's backward, which leaves out and the target alone): D's weight gradients into
  // D.GE / D.GRD, the fake (out) pass, then the real one(s). The activations of a recordGanG forward are reused for the
  // fake pass; a step without the generator's term runs that forward here.
  recordGanD(g) {
    const D = this.D, N = this.N, o = 4 * g.slot, sc = 1 / g.nm;
    if (!g.ganOn) D.recordForward({ X: this.out.buf, eff: false });
    this.op("mp_softplus", [D.logits, this.GLOSS, this.DL], { n: N, sgn: -1, scale: sc, outIdx: o + 1, accV: 0, accG: 0 }, 1);
    D.recordBackward({ DL: this.DL, dw: true });
    D.recordForward({ X: this.T, OUT: this.LGR, eff: false });
    this.op("mp_softplus", [this.LGR, this.GLOSS, this.DLR], { n: N, sgn: 1, scale: sc, outIdx: o + 1, accV: 1, accG: 0 }, 1);
    if (g.doR1) {
      const CHW = this.outN / N;
      this.op("noise", [this.T, this.SIGR, this.XN], { N, CHW, seed: g.seed, step: g.noiseStep }, g256(this.outN));
      D.recordForward({ X: this.XN, OUT: this.LGN, eff: false });
      this.clear(this.DLN);                                                  // mp_r1 adds to both gradients (DLR holds the real term's)
      this.op("mp_r1", [this.LGR, this.LGN, this.GLOSS, this.DLR, this.DLN], { n: N, sigma: this.r1Sigma, scale: 0.5 * g.r1 * g.r1_every * sc, outIdx: o + 2, accV: 0, accG: 1 }, 1);
      D.recordBackward({ DL: this.DLN, dw: true });                         // the noised pass's activations are current
      D.recordForward({ X: this.T, OUT: this.LGR, eff: false });            // back to the real pass for its gradient
    }
    D.recordBackward({ DL: this.DLR, dw: true });
  }
  // after all micro-batches of a step: dL/dW, global-norm clip + Adam (step counts from 1 at the first D step), renorm; EFF for the next
  recordDStep({ lr, step, ...adam }) {
    this.D.recordGradW();
    this.D.recordAdam({ lr, step, ...adam });
    this.D.recordRenorm();
  }

  // ---- backward ------------------------------------------------------------------------------------
  #dw(s, pc, { X, GNS, DY }) {
    recordConvDw(this, { ...s, N: this.N, acc: 1 }, { X, GNS, DY, PART: this.DWP, GRD: this.GRD }, pc);
  }
  #gnBack(X, GNS, DA, DX, C, HW, gName, acc) {
    const N = this.N, v = { N, C, HW, cpg: C / GROUPS, gOff: this.off[gName], act: 1 };
    this.op("gn_bwd_red", [X, GNS, DA, this.GP], v, N * GROUPS);
    this.op("gn_bwd_dx", [X, GNS, DA, this.GP, this.PRM, DX], { ...v, acc }, g256(N * C * HW));
    this.op("gn_pgrad", [this.GP, this.GRD], { N, C, gOff: this.off[gName], acc: 1 }, g256(C));
  }

  // Backward from the upstream gradient in G[0] (the net output's). Returns the buffer holding the gradient
  // of the net input (not computed when the first op is conv_in).
  recordBackward() {
    const N = this.N;
    let a = this.G[0], b = this.G[1];
    for (let i = this.L.length - 1; i >= 0; i--) {
      const l = this.L[i];
      if (l.kind === "conv_in") {
        this.#dw(l.s, l.pc, { X: l.X, GNS: this.DUMMY, DY: a });
        a = null;
      } else if (l.kind === "srout") {
        this.#dw(l.s, l.pc, { X: l.X, GNS: l.G, DY: a });
        recordConvDx(this, { ...l.s, N, acc: 0 }, { DY: a, PRM: this.PRM, DX: this.DA });
        this.#gnBack(l.X, l.G, this.DA, b, l.cin, l.hi * l.hi, "n_out.g", 0);
        [a, b] = [b, a];
      } else {
        const lo2 = l.lo * l.lo, hi2 = l.hi * l.hi;
        // skip path -> b
        if (l.ss) {
          this.#dw(l.ss, l.pcs, { X: l.X, GNS: this.DUMMY, DY: a });
          recordConvDx(this, { ...l.ss, N, acc: 0 }, { DY: a, PRM: this.PRM, DX: b });
        } else if (l.up) {
          this.op("up2_bwd", [a, b], { N, C: l.cin, H: l.lo, W: l.lo, acc: 0 }, g256(N * l.cin * lo2));
        } else {
          this.op("copy", [a, b], { n: N * l.cin * lo2, acc: 0 }, g256(N * l.cin * lo2));
        }
        // c2, n2
        this.#dw(l.s2, l.pc2, { X: l.H1, GNS: l.G2, DY: a });
        recordConvDx(this, { ...l.s2, N, acc: 0 }, { DY: a, PRM: this.PRM, DX: this.DA });
        this.#gnBack(l.H1, l.G2, this.DA, this.DH, l.cout, hi2, `${l.name}.n2.g`, 0);
        // c1, n1 (adds to b)
        this.#dw(l.s1, l.pc1, { X: l.X, GNS: l.G1, DY: this.DH });
        recordConvDx(this, { ...l.s1, N, acc: 0 }, { DY: this.DH, PRM: this.PRM, DX: this.DA });
        this.#gnBack(l.X, l.G1, this.DA, b, l.cin, lo2, `${l.name}.n1.g`, 1);
        [a, b] = [b, a];
      }
    }
    return a;
  }

  // ---- steps ---------------------------------------------------------------------------------------
  // One micro-batch: forward, loss, backward, accumulated into GRD (call zeroGrad() first for a step). invImg (needed
  // with opts.lpips) is 1 / images in the full batch.
  recordAccumulate({ inv, slot = 0, invImg = 0, gan = null }) {
    this.recordForward();
    this.recordLoss({ inv, slot });
    if (this.lp) this.recordLpips({ invImg, slot });
    if (gan && !this.D) throw new Error("recordAccumulate: gan needs a trainer created with opts.gan");
    if (gan?.dOn && !gan.effDone) this.D.recordEff();
    if (gan?.ganOn) this.recordGanG(gan);
    this.dXin = this.recordBackward();
    if (gan?.dOn) this.recordGanD(gan);
  }

  // Adam with global-norm clipping (the kit's adamw, wd 0 as torch.optim.Adam). step counts from 1.
  adamStep({ lr, step, wd = 0, b1 = 0.9, b2 = 0.99, eps = 1e-8, clip = 1.0 }) {
    const n = this.nParams;
    this.op("sqsum", [this.GRD, this.PARTN], { n }, this.NPART);
    this.op("norm", [this.PARTN, this.NRM], { n: this.NPART }, 1);
    this.op("adamw", [this.PRM, this.GRD, this.AM, this.AV, this.NRM], { n, headOff: n, lr, lrHead: lr, wd, b1, b2, eps,
      bc1: 1 - b1 ** step, bc2s: Math.sqrt(1 - b2 ** step), clip }, Math.ceil(n / 256));
  }

  // EMA of the parameters, d as in upsample.py: min(0.999, (1 + step) / (10 + step)) (step from 0)
  static emaDecay(step, max = 0.999) { return Math.min(max, (1 + step) / (10 + step)); }
  recordEma(d) { this.op("ema", [this.PRM, this.EMA], { n: this.nParams, d }, Math.ceil(this.nParams / 256)); }
}
