// The 64 -> 256 upsampler of wgsl-image-diffusion/train/upsample.py on ConvTrainer. upsampleLayout() is that
// file's layout() ported op for op; the flat parameter layout (paramLayout in convnet.js) is run/reference.py's
// and fixtures/gradcheck/meta.json's: conv weights [Cin][K][K][Cout] then bias, GroupNorm gamma then beta, per
// block in forward order (n1, c1, n2, c2, skip if cin != cout), srout as n_out, conv_out.
import { ConvTrainer, paramLayout } from "./convnet.js";

export function upsampleLayout() {
  const ops = [["conv_in", "conv_in", 3, 64]];
  for (let i = 0; i < 6; i++) ops.push(["srres", `r${i}`, 64, 64]);
  ops.push(["up", "up1", 64, 64], ["srres", "r6", 64, 64], ["srres", "r7", 64, 64], ["up", "up2", 64, 64],
    ["srres", "r8", 64, 32], ["srres", "r9", 32, 32], ["srout", "out", 32, 3]);
  return ops;
}

export const upsamplerParams = () => paramLayout(upsampleLayout());

// N images per micro-batch at `lo` x `lo` input (64 -> 256, or 16 -> 64 for quick checks); output is 4 lo.
// lpips: { w, weights, layout } adds the LPIPS term to the training loss (web/lpips.js); null = L1 only.
// gan: { chans, params, r1_sigma } builds the discriminator for the GAN term (web/mpdisc.js, convnet.js); null = none.
export function createUpsampler(device, { N, lo = 64, train = true, lpips = null, gan = null }) {
  return ConvTrainer.create(device, { ops: upsampleLayout(), N, res: lo, train, lpips, gan });
}
