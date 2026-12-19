// Smoke check: one conv3 forward (recordConv from the webgpu-kit train/conv.js) on random input, read back and
// compared with a float64 JS reference. Run by run/headless.mjs:
//   node run/headless.mjs smoke:smoke
import { SpecRunner } from "./webgpu-kit/train/spec.js";
import { convKernels, recordConv } from "./webgpu-kit/train/conv.js";

// Small deterministic generator (mulberry32) so the run is reproducible.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function smoke(device, io) {
  const N = 1, Cin = 4, Cout = 8, H = 8, W = 8, K = 3, hk = 1, wOff = 0;
  const r = rng(12345);
  const X = Float32Array.from({ length: N * Cin * H * W }, () => r() * 2 - 1);
  // PRM = [W as [Cin][K][K][Cout] | b]
  const nW = Cin * K * K * Cout;
  const PRM = Float32Array.from({ length: nW + Cout }, () => (r() * 2 - 1) * 0.5);
  const GNS = new Float32Array(2 * N * Cin); // unused with xf = 0; bound for the layout

  const rn = new SpecRunner(device);
  await rn.compile(convKernels());
  const bX = rn.buf("X", X.length, X);
  const bP = rn.buf("PRM", PRM.length, PRM);
  const bG = rn.buf("GNS", GNS.length, GNS);
  const bR = rn.buf("R", 16);
  const bY = rn.buf("Y", N * Cout * H * W);
  recordConv(rn, { K, N, Cin, Hin: H, Win: W, Cout, wOff, up: 0, hasB: 1, xf: 0, res: 0, acc: 0 },
    { X: bX, PRM: bP, GNS: bG, R: bR, Y: bY });
  const got = await rn.read(bY);

  // float64 reference: Y[n,co,y,x] = b[co] + sum_{ci,ky,kx} W[ci,ky,kx,co] * X[n,ci,y+ky-1,x+kx-1] (zero pad)
  let maxErr = 0, maxRef = 0;
  for (let n = 0; n < N; n++) for (let co = 0; co < Cout; co++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let a = PRM[nW + co];
    for (let ci = 0; ci < Cin; ci++) for (let ky = 0; ky < K; ky++) for (let kx = 0; kx < K; kx++) {
      const iy = y + ky - hk, ix = x + kx - hk;
      if (iy < 0 || iy >= H || ix < 0 || ix >= W) continue;
      a += PRM[((ci * K + ky) * K + kx) * Cout + co] * X[((n * Cin + ci) * H + iy) * W + ix];
    }
    const ref = a, g = got[((n * Cout + co) * H + y) * W + x];
    maxErr = Math.max(maxErr, Math.abs(g - ref));
    maxRef = Math.max(maxRef, Math.abs(ref));
  }
  const maxRel = maxErr / Math.max(maxRef, 1e-30);
  io.log(`smoke conv3 ${Cin}->${Cout} ${H}x${W}: maxRel ${maxRel.toExponential(2)}`);
  return { ok: maxRel <= 1e-4, maxRel, n: got.length };
}
