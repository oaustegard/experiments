// LPIPS (the `lpips` package, net="alex", version 0.1) as a training loss on a SpecRunner: forward of two image
// batches, the per-image value, and the gradient of the value with respect to the first batch (the net's output),
// through clamp(-1, 1). Built from the kit's train/lpips.js kernels; the AlexNet and linear-layer weights are frozen,
// so only input gradients exist. The runner must be compiled with lpipsKernels() (re-exported here).
//
//   const { weights, layout } = await loadLpipsWeights(io, base);   // base/alex_weights.bin + base/alex_layout.json
//   const lp = new Lpips(runner, { N, res, weights, layout });       // N images of res x res, 3 channels
//   lp.setScale(s);                                                   // upstream gradient of every image's value
//   lp.recordForward({ SR, T });          // lp.OUT[n] = LPIPS(clamp(SR[n], -1, 1), T[n]); T is in [-1, 1] already
//   lp.recordBackward({ SR, DSR, acc });  // DSR [+]= s * dLPIPS[n]/dSR[n] (zero where SR is outside [-1, 1])
//
// weights: alex_weights.bin as f32 (run/lpips_ref.py): conv1..conv5 each [Cin][K][K][Cout] then bias [Cout], then the
// five 1x1 linear layers as [C] vectors; layout: its JSON (offsets, stride, pad, where a maxpool precedes a conv).
// As upsample.py: loss += w * lpips(sr.clamp(-1, 1), hi).mean(); the caller picks s = w / (images in the batch).
import { lpipsKernels, recordLconv, recordLconvDx, recordMpool, recordMpoolDx, recordLpScale, recordLpNorm, recordLpNormDx,
  recordLpLin, recordLpLinDx, recordClampDx, convOut, poolOut, LP_SHIFT, LP_SCALE } from "./webgpu-kit/train/lpips.js";

export { lpipsKernels };

// base: a directory (URL or path io.fetchBytes understands) holding alex_weights.bin and alex_layout.json.
export async function loadLpipsWeights(io, base) {
  const b = base.replace(/\/$/, "");
  const [bytes, layout] = await Promise.all([io.fetchBytes(`${b}/alex_weights.bin`), io.fetchJson(`${b}/alex_layout.json`)]);
  const u8 = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { weights: new Float32Array(u8.slice().buffer), layout };
}

export class Lpips {
  constructor(rn, { N, res, weights, layout }) {
    this.rn = rn; this.N = N; this.res = res;
    if (weights.length !== layout.total) throw new Error(`lpips weights: ${weights.length} floats, layout ${layout.total}`);
    layout.shift.forEach((v, c) => { if (Math.abs(v - LP_SHIFT[c]) > 1e-6 || Math.abs(layout.scale[c] - LP_SCALE[c]) > 1e-6) throw new Error("lpips layout: scaling-layer constants differ from the kit's"); });
    const find = (name) => { const t = layout.tensors.find((x) => x.name === name); if (!t) throw new Error(`lpips layout: no ${name}`); return t; };
    // geometry of the five conv layers: the pool (if any) before it, then the conv, relu fused
    const L = [];
    let H = res;
    for (let i = 0; i < 5; i++) {
      const w = find(`conv${i + 1}.weight`), lin = find(`lin${i + 1}.weight`);
      const l = { Cin: w.cin, Cout: w.cout, K: w.k, stride: w.stride, pad: w.pad, wOff: w.offset, linOff: lin.offset };
      if (layout.pools[i]) { l.Hp = poolOut(H); l.poolIn = H; H = l.Hp; if (H < 1) throw new Error(`lpips: res ${res} is too small`); }
      l.Hin = H; l.Hout = convOut(H, l.K, l.stride, l.pad);
      if (l.Hout < 1) throw new Error(`lpips: res ${res} is too small`);
      l.HW = l.Hout * l.Hout; l.nOut = N * l.Cout * l.HW; l.nPool = layout.pools[i] ? N * l.Cin * l.Hp * l.Hp : 0;
      H = l.Hout;
      L.push(l);
    }
    this.L = L;
    const f = (n, label) => rn.buf(label, n);
    this.PRM = rn.buf("lpips.prm", weights.length, weights);
    const nImg = N * 3 * res * res;
    this.OUT = f(N, "lpips.out"); this.GL = f(N, "lpips.gl"); this.scale = null;
    this.S = f(nImg, "lpips.s"); this.D = f(nImg, "lpips.d");              // scaled input / its gradient (D: target's scaled input first)
    this.A = { R: L.map((l) => f(l.nOut, "lpips.a.relu")), F: L.map((l) => f(l.nOut, "lpips.a.feat")), I: L.map((l) => (l.nPool ? f(l.nPool, "lpips.a.pidx") : null)) };
    const even = Math.max(...L.filter((_, i) => i % 2 === 0).map((l) => l.nOut)), odd = Math.max(...L.filter((_, i) => i % 2 === 1).map((l) => l.nOut));
    const rb = [f(even, "lpips.b.r0"), f(odd, "lpips.b.r1")];                // the target pass keeps only its features
    const maxPool = Math.max(...L.map((l) => l.nPool)), bIdx = f(maxPool, "lpips.b.pidx");   // never read: the target has no backward
    this.B = { R: L.map((_, i) => rb[i % 2]), F: L.map((l) => f(l.nOut, "lpips.b.feat")), I: L.map(() => bIdx) };
    this.P = f(maxPool, "lpips.pool");                                      // pooled input of a conv; the gradient of it on the way back
    this.dR = [f(even, "lpips.dr0"), f(odd, "lpips.dr1")];
    this.DF = f(Math.max(...L.map((l) => l.nOut)), "lpips.df");
  }

  // Upstream gradient of each image's value (the loss weight over the batch size). Written when it changes.
  setScale(s) {
    if (this.scale === s) return;
    this.rn.device.queue.writeBuffer(this.GL, 0, new Float32Array(this.N).fill(s));
    this.scale = s;
  }

  #forward(X, st, clamp, S) {
    const rn = this.rn, N = this.N;
    recordLpScale(rn, { N, HW: this.res * this.res, clamp }, { X, Y: S });
    let cur = S;
    this.L.forEach((l, i) => {
      if (l.nPool) { recordMpool(rn, { N, C: l.Cin, Hin: l.poolIn, Win: l.poolIn }, { X: cur, Y: this.P, IDX: st.I[i] }); cur = this.P; }
      recordLconv(rn, { N, Cin: l.Cin, Hin: l.Hin, Win: l.Hin, Cout: l.Cout, K: l.K, stride: l.stride, pad: l.pad, wOff: l.wOff, relu: 1 }, { X: cur, PRM: this.PRM, Y: st.R[i] });
      recordLpNorm(rn, { N, C: l.Cout, HW: l.HW }, { X: st.R[i], Y: st.F[i] });
      cur = st.R[i];
    });
  }

  // OUT[n] = LPIPS(clamp(SR[n], -1, 1), T[n]), summed over the five layers. Keeps SR's activations for the backward.
  recordForward({ SR, T }) {
    this.#forward(SR, this.A, 1, this.S);
    this.#forward(T, this.B, 0, this.D);
    this.L.forEach((l, i) => recordLpLin(this.rn, { N: this.N, C: l.Cout, HW: l.HW, wOff: l.linOff, acc: i ? 1 : 0 },
      { F0: this.A.F[i], F1: this.B.F[i], PRM: this.PRM, OUT: this.OUT }));
  }

  // DSR [+]= GL[n] * dLPIPS[n] / dSR[n], through the clamp; after recordForward, with the same SR and T buffers.
  recordBackward({ SR, DSR, acc = 1 }) {
    const rn = this.rn, N = this.N, L = this.L;
    for (let i = 4; i >= 0; i--) {
      const l = L[i];
      recordLpLinDx(rn, { N, C: l.Cout, HW: l.HW, wOff: l.linOff }, { F0: this.A.F[i], F1: this.B.F[i], PRM: this.PRM, GL: this.GL, DF: this.DF });
      recordLpNormDx(rn, { N, C: l.Cout, HW: l.HW, acc: i < 4 ? 1 : 0 }, { X: this.A.R[i], DY: this.DF, DX: this.dR[i % 2] });
      const cv = { N, Cin: l.Cin, Hin: l.Hin, Win: l.Hin, Cout: l.Cout, K: l.K, stride: l.stride, pad: l.pad, wOff: l.wOff, relu: 1, acc: 0 };
      if (i === 0) {
        recordLconvDx(rn, cv, { DY: this.dR[0], Y: this.A.R[0], PRM: this.PRM, DX: this.S });       // gradient of the scaled input; S is dead
        recordLpScale(rn, { N, HW: this.res * this.res, bwd: 1 }, { X: this.S, Y: this.D });
        recordClampDx(rn, N * 3 * this.res * this.res, { X: SR, DY: this.D, DX: DSR }, acc);
      } else if (l.nPool) {
        recordLconvDx(rn, cv, { DY: this.dR[i % 2], Y: this.A.R[i], PRM: this.PRM, DX: this.P });
        recordMpoolDx(rn, { N, C: l.Cin, Hin: l.poolIn, Win: l.poolIn, acc: 0 }, { DY: this.P, IDX: this.A.I[i], DX: this.dR[(i - 1) % 2] });
      } else {
        recordLconvDx(rn, cv, { DY: this.dR[i % 2], Y: this.A.R[i], PRM: this.PRM, DX: this.dR[(i - 1) % 2] });
      }
    }
  }
}
