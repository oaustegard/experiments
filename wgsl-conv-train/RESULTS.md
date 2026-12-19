# wgsl-conv-train — training a convolutional network in the browser, on WebGPU

A trainer for small convolutional networks written in WGSL, run in a browser tab on Oskar's Mac (an M5 Max) through
the GPU bridge (a page there that runs WebGPU jobs pushed to a repo). The network it trains is the
644,227-parameter 64→256 upsampler of `wgsl-image-diffusion`: residual 3×3 conv blocks with GroupNorm and
SiLU, nearest 2× upsampling, and an output added to the input upsampled 4×. Forward and backward kernels
for conv, GroupNorm, SiLU and upsampling, the L1 loss, Adam and EMA all run on the GPU; the kernels live in
[oaustegard/webgpu-kit](https://github.com/oaustegard/webgpu-kit) from v0.3.0 and are vendored in `web/webgpu-kit/`.
There is no page for readers: `web/` holds the trainer modules, and `bridge/` the jobs that run them.

## Answer

Can a laptop's GPU, reached only through a browser tab, train a real image network, and does it agree with
PyTorch? Yes. Gradients through the whole upsampler match a float64 PyTorch reference to 1.4e-6 relative
error on the Mac, no worse than PyTorch's own float32. <!-- @evidence[[results/gradcheck_mac_summary.txt#L13]] -->
400 training steps at batch 8 take 99 ms each (PyTorch on a 4-thread cloud CPU, the reference here: 2,985 ms; PyTorch on the Mac's GPU was not measured), <!-- @evidence[[results/traj_compare.json#mac_ms_per_step]] --> <!-- @evidence[[results/traj_compare.json#torch_cpu_ms_per_step_median]] -->
and end with parameters within 0.11% of PyTorch's. <!-- @evidence[[results/traj_compare.json#final_params_rel_l2]] -->
A 30,000-step L1 run at batch 16 (about 200 ms a step, five 30-minute jobs) reached 28.37 dB PSNR on 500 held-out photos, against 26.94 for bicubic. <!-- @evidence[[results/eval_mac_long_ema_30000.json#upsampler.psnr]] --> <!-- @evidence[[results/eval_mac_long_ema_30000.json#bicubic.psnr]] -->
Trained on pixel error (L1) alone the picture is soft: LPIPS, a perceptual distance where lower is better, is 0.299 against 0.414 for bicubic, <!-- @evidence[[results/eval_mac_long_ema_30000.json#upsampler.lpips]] -->
while the same network trained on Kaggle GPUs with LPIPS and a GAN term reaches 0.094; those losses are the next step here.

## Findings

1. **Gradients match float64 PyTorch as closely as float32 PyTorch does.** On the Mac, over all 88 parameter tensors of the upsampler at 64→256, the worst relative L2 error is 1.36e-6 (PyTorch f32: 3.15e-5), the Adam update 4.8e-5, and no gradient changes sign (`results/gradcheck_mac_summary.txt`; SwiftShader gives the same within 2e-8, `results/gradcheck_swiftshader_summary.txt`). <!-- @evidence[[results/gradcheck_mac_summary.txt#L13-L15]] -->
2. **A 400-step trajectory tracks PyTorch's.** Same data, noise and initial weights at batch 8: the loss differs by 1.3e-7 relative over the first 10 steps and 1.3e-4 on average over all 400; the final parameters differ by 0.11% and the EMA weights score 27.6617 dB on the holdout against PyTorch's 27.6616 (`results/traj_compare.json`, `results/eval_mac_ema_400.json`, `results/eval_torch_ema_400.json`). <!-- @evidence[[results/traj_compare.json#loss_rel_diff.first10_mean]] --> <!-- @evidence[[results/traj_compare.json#loss_rel_diff.mean]] --> <!-- @evidence[[results/eval_mac_ema_400.json#upsampler.psnr]] --> <!-- @evidence[[results/eval_torch_ema_400.json#upsampler.psnr]] -->
3. **A training step at batch 16 takes about 197 ms on the Mac** (`results/mac_long1.json`), close to the 215 ms projected from timing each kernel on its own (`results/kit_conv_mac.json`). The 3×3 convs run at 2.4 to 7.4 TFLOPS; the slowest kernel relative to its work is the weight gradient of the last conv (32 → 3 channels), at 0.31 TFLOPS. <!-- @evidence[[results/mac_long1.json#ms_per_step]] --> <!-- @evidence[[results/kit_conv_mac.json#projected_step_ms]] -->
4. **L1 training improves slowly after the first few thousand steps:** holdout PSNR of the EMA weights 28.03 dB at 2,000 steps, 28.20 at 6,000, 28.37 at 30,000; LPIPS 0.307 at 6,720 and 0.299 at 30,000 (`results/mac_long1.json`, `results/eval_mac_long_ema_30000.json`). Bicubic is 26.94 dB and LPIPS 0.414. <!-- @evidence[[results/mac_long1.json#evals_mac.0.psnr]] --> <!-- @evidence[[results/mac_long1.json#evals_mac.2.psnr]] --> <!-- @evidence[[results/eval_mac_long_ema_30000.json#upsampler.lpips]] -->

## Method

**Network and data.** The upsampler of `wgsl-image-diffusion/train/upsample.py`, ported op for op in
`web/upsampler.js` with the same flat parameter layout (conv weights [Cin][K][K][Cout] then bias, GroupNorm
gamma then beta). Training pairs are AFHQv2's 15,803 photos reduced to 64×64 (Lanczos) and 256×256, stored
on R2 as 40 shards of 400 raw-u8 pairs (`run/data_export.py`) and cached in the bridge tab after the first
job. The 500-image holdout is `np.random.default_rng(0).permutation(15803)[:500]`; half the inputs get
mild Gaussian noise or blur, as in the Kaggle trainer.

**Trainer** (`web/convnet.js`, `web/train_run.js`). `ConvTrainer` builds the forward and backward passes
from the op list on the kit's kernels: conv forward, input gradient and split-K weight gradient, with
GroupNorm, its affine and SiLU applied as the input loads; nearest 2× upsampling fused into the conv;
residual adds; GroupNorm statistics and backward. Adam (2e-4, betas 0.9/0.99), gradient clipping at 1.0,
EMA with decay min(0.999, (1+t)/(10+t)). A job (`bridge/train_job.js`) runs as many steps as fit in its
time budget, returns the parameters, Adam state and EMA, and the next job resumes from them.

**Checks.**
- **Kernels** (`bridge/kit_conv_job.js`): the kit's 36 conv and GroupNorm cases against reference implementations; all pass on the Mac (`results/kit_conv_mac.json`).
- **Gradients** (`bridge/gradcheck_job.js`, `run/reference.py`): forward, loss, every parameter gradient
  and one Adam update against PyTorch in float64, with PyTorch float32 beside it for scale, at 16→64 and
  64→256.
- **Trajectory** (`run/reference.py traj`, `run/compare.py`): 400 steps from the same initial weights, batch
  indices, flips and noise in PyTorch and on the Mac.
- **Quality** (`run/reference.py eval`): PSNR and LPIPS (AlexNet) on the 500 held-out images, against
  nearest and bicubic upscaling.

**Not done.** LPIPS and GAN losses in the browser (`webgpu-kit`'s unreleased `train/lpips.js` has the
AlexNet forward and backward kernels; `run/lpips_ref.py` writes their fixture); training on any GPU but
the Mac's.

**Cost.** No paid compute: the Mac's GPU through the bridge, and this container's CPU for the references.

## Log

### Round 1 — kernels, gradcheck, timing (2026-12-19)

A request from a parallel Claude session, approved by Oskar: use the GPU bridge as a training platform, starting
with the upsampler; write the backward kernels for conv, GroupNorm, SiLU and upsampling; L1 first, then
LPIPS, then the GAN head; gradcheck each against PyTorch. The kernels went into webgpu-kit with parity
cases (v0.3.0); SwiftShader and then the Mac passed the gradcheck (Finding 1) and the per-kernel timing
projected 215 ms a step at batch 16.

### Round 2 — trajectory and the long L1 run (2026-12-19)

The 400-step trajectory matched PyTorch (Finding 2) and took under two minutes on the Mac. The long run
went in five chained jobs, each under the bridge's 30-minute job limit. The first resubmission failed at once: the config gave the total step count
where the trainer reads the number of steps to run, so it asked for 36,720. The bridge page's progress bar
stayed at "loading code · 1%" through the second job, because the trainer did not report progress; it does
now. The run ended at 30,000 steps and 28.37 dB (Finding 4).
