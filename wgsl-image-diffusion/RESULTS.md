# wgsl-image-diffusion — image diffusion models in hand-written WGSL

Two small diffusion models that draw 64×64 pictures in the browser, every layer in WGSL compute shaders
written for them and no ML library on the page. One draws animal faces (cat, dog or wild animal, trained
on AFHQv2), the other human faces (four classes from CelebA's male/female and smiling labels). The page
can also start from a picture you upload or sketch, redo only a part you paint over, and blend two classes.

Live page: [austegard.com/experiments/wgsl-image-diffusion/web/](https://austegard.com/experiments/wgsl-image-diffusion/web/)
(`web/index.html`; `?m=faces` opens the face model). It needs WebGPU: Chrome or Edge 113+, Safari 26+ or
Firefox 141+. Pick an animal (or a kind of face) and press Generate to watch the picture form step by step.
"Start from: A picture" lets you upload a photo, start a sketch, or reuse the result; Strength sets how far
the result may move from that picture (low stays close, 1 keeps only the rough layout). The "Mark to redo"
brush paints the part to regenerate while the rest stays fixed, and "Blend with" mixes two classes. The
Newer controls, each with an address parameter that the page keeps in step with the control, so the
address bar is always a shareable link:

- **Speed: Standard or Fast** (`?net=student&steps=1|2|4`). Standard runs the model itself, 24 or more
  guided steps. Fast, for the animal model only, runs a second network trained to imitate it in 1, 2 or
  4 steps (a distilled "student"; the original is its "teacher").
- **Size: 64×64 or 256×256** (`?size=64`; 256 is the default). 256 enlarges each picture with a small
  upsampler network trained on animal photos.
- **Live** (`?live=1`) redraws with Fast many times a second while the noise and the animal drift, so one
  animal morphs into another every few seconds; pressing an animal steers to it.
- **Auto-generate** (`?auto=1`) starts a new picture shortly after each one finishes.
- **Words** (`?m=words`, experimental): the animal model fine-tuned to take a prompt built only from words that
  tag its training photos, picked one at a time from a list that shows each word's photo count.

The page downloads the trained weights from Cloudflare R2, 46.5 MB per model (and 46.5 MB more for the
student, 2.6 MB for the upsampler):
`https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/wgsl-image-diffusion/model/weights.bin` (animals) and
`.../model-faces/weights.bin` (faces). Each model's tensor names, offsets and shapes are in `web/model/manifest.json` and
`web/model-faces/manifest.json`.

![24 samples from the animal model after 60k training steps: cats, dogs, wild animals](results/samples_afhq_060000.png)

![On Oskar's M5 Max, enlarged to 256×256: rows cat, dog, wild; columns Fast at 1, 2 and 4 steps, then Standard at 24 steps](results/demo_mac_final_grid256.jpg)

![Eight Live frames from a cat to a cheetah: the pose drifts smoothly, the species switches near the middle](results/live_morph_strip.jpg)

## Answer

Oskar Austegard, who runs this repo, asked whether a model that makes seamless textures in the browser
could make images, and later whether it could draw in 1 to 4 steps instead of 24, and larger. Both work.

A 23.2M-parameter diffusion model with self-attention draws a 64×64 animal face in 401 ms on an M5 Max Mac, matching PyTorch at 77.5 dB PSNR. <!-- @evidence[[results/mac_afhq.json#outputs.runs.1.total_ms]] --> <!-- @evidence[[results/mac_vs_torch_afhq.json#psnr_db]] -->
FID-5k (distance from the training photos; lower is better) is 7.66 for animals and 8.85 for faces. <!-- @evidence[[results/afhq_eval.jsonl#5.fid]] --> <!-- @evidence[[results/celeba_eval.jsonl#4.fid]] -->

A student network, trained to imitate the animal model in fewer steps, scores FID-2k 11.20, 9.22 and 10.84 at 1, 2 and 4 steps, against 11.32 for the 24-step original in the same test: <!-- @evidence[[results/distill/fid_b2.jsonl#1.fid]] --> <!-- @evidence[[results/distill/fid_b2.jsonl#3.fid]] -->
as good at one step, better at two (FID-2k reads higher than FID-5k). It takes 14 to 43 ms instead of 404. <!-- @evidence[[results/demo_mac_final.json#runs.3.median_ms]] -->
A small upsampler enlarges to 256×256 at LPIPS 0.094 (perceptual distance; bicubic: 0.414). <!-- @evidence[[results/upsampler/eval_up1.json#upsampler.lpips]] -->
At one step the GPU work allows 53 animation frames a second, but blended classes snap between species. <!-- @evidence[[results/live_mac.json#1.fps]] -->

## Findings

1. **The animal model runs at 401 ms for 24 guided steps on a Mac and matches PyTorch at 77.5 dB PSNR** from fixed noise with the final weights (Round 3, `results/mac_afhq.json`, `results/mac_vs_torch_afhq.json`). <!-- @evidence[[results/mac_afhq.json#outputs.runs.1.total_ms]] --> <!-- @evidence[[results/mac_vs_torch_afhq.json#psnr_db]] -->
2. **The face model is as fast (387 ms) and matches PyTorch at 84.4 dB** (Round 4, `results/mac_celeba.json`, `results/mac_vs_torch_celeba.json`). <!-- @evidence[[results/mac_celeba.json#outputs.runs.1.total_ms]] --> <!-- @evidence[[results/mac_vs_torch_celeba.json#psnr_db]] -->
3. **Computing the conditioning vectors on the CPU cost more than the network.** Each step needs every res block's FiLM projection (26 blocks, 2.0M multiply-adds per call), about 12 ms per call in JavaScript, and a guided step makes two calls (the chosen class and the unconditional one); moving them to one WGSL kernel for all steps took 24 guided steps from 937 ms to 402 ms with the same weights (Round 2, `results/mac_fixture.json`, `results/mac_fixture_gpufilm.json`). <!-- @evidence[[results/mac_fixture.json#outputs.runs.1.total_ms]] --> <!-- @evidence[[results/mac_fixture_gpufilm.json#outputs.runs.1.total_ms]] -->
4. **Attention is cheap at this size**: a guided 64×64 forward pass takes 15.3 ms on the Mac and 13.8 ms with the attention dispatches skipped (Round 3, `results/mac_afhq.json`). <!-- @evidence[[results/mac_afhq.json#outputs.fwd_ms]] --> <!-- @evidence[[results/mac_afhq.json#outputs.fwd_no_attn_ms]] -->
5. **Animal quality, FID-5k against all 15,803 training images:** 7.66 at guidance 2 with 48 steps; with 24 steps 8.10 at guidance 1.5, 8.50 at 2, 8.55 without guidance and 10.15 at 3; with 12 steps 10.97 (Round 3, `results/afhq_eval.jsonl`). The floor, 5,000 real images against all of them, is 1.45. <!-- @evidence[[results/afhq_eval.jsonl#5.fid]] --> <!-- @evidence[[results/afhq_eval.jsonl#1.fid]] --> <!-- @evidence[[results/afhq_eval.jsonl#4.fid]] --> <!-- @evidence[[results/afhq_floor.json#fid]] -->
6. **The animal model does not copy training photos.** In Inception feature space the median sample is 7.13 from its nearest training image, against 6.41 between a training image and its nearest other one, and none of 1,000 samples is closer to a training image than the closest 1% of real pairs (Round 3, `results/afhq_copy_check.json`; the 24 closest pairs are in `results/afhq_copy_check.png`). <!-- @evidence[[results/afhq_copy_check.json#gen_nn_median]] --> <!-- @evidence[[results/afhq_copy_check.json#real_nn_median]] -->
7. **Face quality, FID-5k against all 162,770 training images:** 8.85 at guidance 2 with 48 steps, against 13.36 with 24 steps (no 12-step run); 13.19 at guidance 1.5 and 14.47 at 3 with 24 steps (Round 4, `results/celeba_eval.jsonl`). The floor is 2.55. Doubling the steps helps the faces far more than the animals (13.36 to 8.85 against 8.50 to 7.66), so the page's default went from 24 to 40 steps (about 0.67 s on the Mac, by the measured 16.7 ms per step). No copying either: median nearest-training distance 8.55 against 8.32 for real pairs, and no sample nearer than the closest 1% of real pairs (`results/celeba_copy_check.json`). <!-- @evidence[[results/celeba_eval.jsonl#4.fid]] --> <!-- @evidence[[results/celeba_eval.jsonl#2.fid]] --> <!-- @evidence[[results/celeba_floor.json#fid]] --> <!-- @evidence[[results/celeba_copy_check.json#gen_nn_median]] -->
8. **Steering needs no retraining.** Three changes to the sampler alone: start part-way through denoising from your picture with noise added (how far is the strength); after every step, put the unmarked pixels back to your picture with the matching amount of noise, so only the marked part is generated; and average two classes' embeddings. The network is untouched; a case with all three matches PyTorch at 2e-6 relative error in f32 (Round 5, `web/_test.html`, `run/test_gpu.mjs`).

9. **The distilled student matches its 24-step teacher at one step and beats it at two.** FID-2k, 2,000 class-balanced samples from each against all 15,803 training images, in the same Kaggle run: student 11.20 at 1 step, 9.22 at 2 and 10.84 at 4; teacher 11.32 at 24 steps with guidance 1.5 (Round 6, `results/distill/fid_b2.jsonl`). The 1-step gap (0.12) is within what a different set of 2,000 samples would move; the 2-step gap (2.1) is not. Two steps is the best setting; four are no better. FID-2k reads higher than the FID-5k of Findings 5 and 7, so compare only within one sample count. <!-- @evidence[[results/distill/fid_b2.jsonl#0.fid]] --> <!-- @evidence[[results/distill/fid_b2.jsonl#1.fid]] --> <!-- @evidence[[results/distill/fid_b2.jsonl#2.fid]] --> <!-- @evidence[[results/distill/fid_b2.jsonl#3.fid]] -->
10. **A stronger GAN term and faster learning rates won at equal training.** After about 3,100 generator steps each, the default settings (GAN weight 3e-3, learning rates 1e-5) gave 13.58, 10.79 and 11.64 at 1, 2 and 4 steps; GAN weight 1e-2 with learning rates 2e-5 gave 12.46, 9.85 and 10.32 (Round 6, `results/distill/fid_a1.jsonl`, `fid_b1.jsonl`). The final student is the second run continued to 6,060 steps. <!-- @evidence[[results/distill/fid_a1.jsonl#0.fid]] --> <!-- @evidence[[results/distill/fid_b1.jsonl#0.fid]] --> <!-- @evidence[[results/distill/fid_b1.jsonl#2.fid]] -->
11. **On the Mac the student takes 13.8, 23.4 and 43.4 ms at 1, 2 and 4 steps, against 403.6 ms for the teacher's 24 guided steps,** running the page's own `diffusion.js` (Round 8, `bridge/demo_job.js`, `results/demo_mac_final.json`). From the same noise its 2-step sample matches PyTorch at 66.1 dB PSNR. <!-- @evidence[[results/demo_mac_final.json#runs.0.median_ms]] --> <!-- @evidence[[results/demo_mac_final.json#runs.3.median_ms]] --> <!-- @evidence[[results/demo_mac_final.json#student2_psnr_db]] -->
12. **The upsampler trades a little PSNR for far lower LPIPS.** On 500 held-out AFHQ photos (64×64 in, the real 256×256 as target), L1 + LPIPS + GAN training gives PSNR 26.92 and LPIPS 0.094; bicubic gives 26.94 and 0.414 (Round 7, `results/upsampler/eval_up1.json`). Trained on L1 alone, the same network reaches 28.37 dB but LPIPS 0.299, sharper numbers on a blurrier picture (`../wgsl-conv-train/results/eval_mac_long_ema_30000.json`). <!-- @evidence[[results/upsampler/eval_up1.json#upsampler.psnr]] --> <!-- @evidence[[results/upsampler/eval_up1.json#bicubic.psnr]] --> <!-- @evidence[[../wgsl-conv-train/results/eval_mac_long_ema_30000.json#upsampler.psnr]] --> <!-- @evidence[[../wgsl-conv-train/results/eval_mac_long_ema_30000.json#upsampler.lpips]] -->
13. **The upscale costs 6.6 ms on the Mac and matches PyTorch to 9.1e-7** (largest absolute pixel difference, values in [-1, 1]) on the student's own 64×64 output (Round 8, `results/demo_mac_final.json`). <!-- @evidence[[results/demo_mac_final.json#runs.1.upscale_median_ms]] --> <!-- @evidence[[results/demo_mac_final.json#upscale_max_abs]] -->
14. **Live mode's frame loop (the GPU work only) runs at 82 frames/s at one step and 64×64, 53 with the upscale to 256, 33 at two steps and 20 at four** (Round 8, `bridge/live_job.js`, `results/live_mac.json`; the GPU work of a frame, without drawing to the screen). The background and pose move smoothly between keyframes, but the species changes within a frame or two near the midpoint: a blend of two class embeddings gives one animal or the other, rarely a hybrid (`results/live_morph_strip.jpg`). <!-- @evidence[[results/live_mac.json#0.fps]] --> <!-- @evidence[[results/live_mac.json#1.fps]] --> <!-- @evidence[[results/live_mac.json#3.fps]] --> <!-- @evidence[[results/live_mac.json#5.fps]] -->

15. **Words: a prompt picker that cannot leave the corpus works for species, colour and background, not for details** (Round 9). Gemini tagged all 15,803 photos with 78 tags in eight slots; the animal model, with one embedding row per tag summed in place of its class, was fine-tuned for 10,296 steps on Oskar's Mac through the browser (1.4 s a step at batch 64, loss steady at 0.110). Sampling each tag against its base species from the same seeds, it follows species, fur colour, background and some dog breeds; eye colour, mouth, age and cat breeds barely change the picture at 64×64 (mean absolute pixel change, image range 2: ginger 0.137, adult 0.018; `results/tags/steer_scores_10296.json`, `results/tags/steer_sheet_10296.png`). The picker offers only the 29 tags that steer. <!-- @evidence[[results/tags/steer_scores_10296.json#ginger.diff]] --> <!-- @evidence[[results/tags/steer_scores_10296.json#adult.diff]] -->

## Method

**Data.** AFHQv2 (`huggan/AFHQv2` on Hugging Face): 15,803 512×512 animal-face photos in three classes,
resized to 64×64 with Lanczos. CelebA (`flwrlabs/celeba`, train split): 162,770 aligned 178×218 celebrity
photos, centre-cropped to 140×140 around the face and resized to 64×64; the class is
2 × Male + Smiling (woman, woman smiling, man, man smiling). Training flips images horizontally only.
AFHQ is CC BY-NC 4.0 and CelebA is for non-commercial research.

**Model** (`train/model.py`). The texture model's U-Net, scaled for images: channels 128/192/256/256 at
64, 32, 16 and 8 pixels, two GroupNorm + FiLM ResBlocks per level on the way down and up, and after every
block at 16×16 and 8×8 a multi-head self-attention block (head dimension 64; GroupNorm, a 1×1 conv to
q, k, v, attention, a 1×1 output projection initialised to zero, residual). The skip from each level is
concatenated once, at the first up block. Time and class embeddings (plus a null class for guidance) are
summed into one 256-d vector that sets every block's FiLM (a per-channel scale and shift after its
normalisation, which is how the time and class reach the network). Guidance (classifier-free) runs each step
on the chosen class and on a null class and pushes the result away from the null one by the guidance factor;
1 turns it off. 23.2M parameters, 46.5 MB as f16.
`layout()` lists the forward pass as ops, and the exporter writes that list into `manifest.json`, so the
runtime builds the network from the same list.

**Training** (`train/train.py`). Rectified flow as in `wgsl-diffusion`: x_t = (1 − t)·x₀ + t·ε, the
model predicts ε − x₀, t is logit-normal, and the class is dropped 10% of the time. 60,000 steps at batch
128, AdamW 2e-4 with 1k warmup and cosine decay to 2e-5, EMA 0.9998, bf16 autocast, on a Colab A100 at
23.3 s per 100 steps. The final logged losses are 0.105 (animals) and 0.078 (faces). <!-- @evidence[[results/train_log_afhq.jsonl#299.loss]] --> <!-- @evidence[[results/train_log_celeba.jsonl#299.loss]] -->

**Runtime** (`web/diffusion.js`). The `wgsl-diffusion` kernels (register-tiled conv with GroupNorm +
FiLM + SiLU applied on load, split-K, fused GroupNorm statistics, upsample-concat, Euler + guidance step,
packed-f16 activations, liveness-based buffer reuse) plus:
- **attention:** one thread per query keeps q and its output accumulator in registers and streams keys
  and values through workgroup memory 16 at a time, with a softmax computed in one pass (running maximum
  and sum). It writes f32, since packed f16 pairs would have two threads writing one word.
- **conv modes:** GroupNorm without SiLU before attention, and an f32 input for the projection after it.
- **FiLM on the GPU:** one kernel computes every block's FiLM vector for every step before sampling.
- **steering in the step kernel:** with a picture and a mask, pixels outside the mask are reset after
  each step to the picture noised to the new time with the starting noise, so the last step lands on the
  picture exactly. Image to image starts at t = strength from the picture noised to that time and takes
  round(steps × strength) steps. A class blend is a weighted sum of class embeddings.

**Checks.**
- **SwiftShader:** `run/test_gpu.mjs` runs `web/_test.html` in headless Chromium against fixtures from
  `train/export.py fixture` (random weights): forward passes at 64×64, 48×80 (attention over 240
  positions, not a multiple of the 64-query workgroup or 16-key tile) and 32×32, a 3-step guided sample,
  and a 5-step sample with a picture, a mask and a class blend, for f32 and f16 storage with and without
  split-K.
- **Apple GPU:** `bridge/bench_job.js` runs on Oskar's Mac (an M5 Max, Chrome 156; WebGPU names the GPU only "apple metal-3") through the GPU bridge, a page there that runs WebGPU jobs pushed to a repo, and returns the same
  checks, timings and a sample from fixed noise; `run/compare_mac.py` builds the PyTorch reference from
  the exported `weights.bin` itself.
- **Quality:** `train/eval.py` draws 5,000 class-balanced samples per setting and computes FID with
  clean-fid's Inception features against every training image, plus the copy check: each sample's
  distance to its nearest training image against real-to-real nearest distances. FID-5k reads higher
  than the FID-50k papers report; compare it with the floor here, not with published numbers.
- **The page:** `run/ui_check.mjs` drives the steering controls in headless Chromium.

**Distillation** (`train/distill.py`, run on Kaggle through `run/kaggle_distill.py`). DMD2 with a GAN
head. Three copies of the teacher's U-Net: the teacher itself, frozen, as the real score (guidance 1.5);
the student, which takes x_t at t in {1, 0.75, 0.5, 0.25} and returns v, so the page's Euler sampler runs
it unchanged with steps = 1, 2 or 4 and guidance 1; and a fake score trained with the teacher's loss on the
student's samples. The student's loss is the DMD gradient (fake score's x₀ minus the real score's, per
sample normalised) plus a non-saturating GAN term from a head on the fake score's 256×8×8 bottleneck. The
head is built from magnitude-preserving layers (arXiv 2612.25388: centred, l2-normalised weights
renormalised after every update, MP leaky ReLU, MP residual sums), with R1 and ADA-style augmentation whose
probability adapts to keep the head's real-image sign near 0.6, since AFHQ is only 15,803 images. Batch 32
per GPU on Kaggle's two T4s in fp16, two fake-score updates per student update, EMA 0.999. A 300-step pilot
ran every stage including checkpoint and FID; each later leg ran 2.5 hours and resumed the last.
FID-2k uses clean-fid's Inception features with a Fréchet distance computed here (clean-fid's own sqrtm
call fails on current scipy). The student keeps the teacher's architecture, so it needed no new kernels.

**Upsampler** (`train/upsample.py`, `web/sr/`). 64×64 in, 256×256 out: a 3→64 conv, six residual blocks at
64×64, nearest 2× upsampling, two blocks at 128×128, another 2×, blocks of 64→32 and 32 at 256×256, then
GroupNorm, SiLU and a conv to 3 channels added to the input upsampled 4× (nearest), so it learns only the
missing detail; 644,227 parameters. Trained on AFHQ's 512×512 photos reduced to 64 and 256 (the 64 with
mild noise or blur half the time, since it will be fed generated pictures), with L1 + LPIPS (AlexNet) and,
after 800 steps, a GAN term from the same kind of MP head. On the page it runs on the conv kernels of
`oaustegard/webgpu-kit` v0.3.0 (vendored in `web/webgpu-kit/`) through `wgsl-conv-train`'s `ConvTrainer`;
`run/sr_check.mjs` checks it against PyTorch on SwiftShader.

**Live** (`web/app.js`, `toggleLive`). Redraws the student every frame from noise that moves along a great
circle between random keyframes (spherical interpolation keeps it the size of real noise) and from class
weights that ease from one class to the next, one keyframe every 4 seconds.

**Prior art.** Three searches found [web-stable-diffusion](https://github.com/mlc-ai/web-stable-diffusion)
(Stable Diffusion in the browser from TVM-generated shaders) and a
[CIFAR-10 DDPM](https://huggingface.co/PeterRabbit/cifar10-ddpm) run through ONNX on WebGPU. They did not
find a hand-written WGSL image diffusion model. Published AFHQ 64×64 models reach FID 2–4 with larger
networks trained on hundreds of millions of images ([VCDM](https://arxiv.org/pdf/2303.16187),
[GDD](https://arxiv.org/pdf/2405.20750)). Image to image is SDEdit, and the masked step is the usual
replacement method of diffusion inpainting.

**Not done.** No FID-5k or face model for the student (FID-2k only, animals only), no phone timing (the animal page was reported working on an iPhone), no 128×128 model,
no text prompts (that needs a text encoder and captioned data), and no ablation without attention.

**Cost.** About 4.1 A100 hours per model at 6.73 compute units per hour, plus about an hour for
evaluation, restarts and 19 minutes when a forgotten first training run shared the GPU (ERRORS.md #1):
about 63 units in all. Distillation and upsampler training ran on
Kaggle's free 2×T4 sessions: about 10.5 hours of the 30-hour weekly quota (four distillation legs, two
upsampler legs), and no Modal spend.

**Reproducing.**

```bash
python3 train/train.py --out run_afhq --steps 60000                    # downloads AFHQv2 (7 GB)
python3 train/train.py --out run_celeba --steps 60000 --dataset celeba # downloads CelebA (9 GB)
python3 train/export.py weights run_afhq/ema.pt web/model afhq
python3 train/export.py weights run_celeba/ema.pt web/model-faces celeba
python3 train/export.py fixture web/test && node run/test_gpu.mjs     # WGSL against PyTorch
cd web && python3 -m http.server 8000                                  # open http://127.0.0.1:8000/
```

## Log

### Round 1 — model, runtime, attention kernel (2026-11-07)

Oskar: "Ok, so we know we can generate textures with diffusion on wgsl; can we generate _images_? What
would that take?" Three options were offered (class-conditional 64² with attention; a latent model over a
pretrained VAE; a port of SD-Turbo or SDXS). He picked the first. Built the model, trainer, exporter and
runtime; f32 and f16 storage, each with and without split-K, matched PyTorch on SwiftShader (f32 about 3e-6 relative, packed f16
about 1e-3 with random weights). Training started on a Colab A100 at 80k steps, was cut to 60k after the
first speed reading (23.3 s per 100 steps), and the restart left the first run alive for 19 minutes
(ERRORS.md #1).

### Round 2 — Mac timing and GPU FiLM (2026-11-07)

On the Mac with random weights, 24 guided 64×64 steps took 937 ms while one forward pass took 15.3 ms:
the FiLM projections in JavaScript cost about 12 ms per call. A WGSL kernel for them brought the 24 steps
to 402 ms.

### Round 3 — animals trained and evaluated (2026-11-07)

60,000 steps in 4.07 hours. Samples at 10k steps already had both eyes and ears in place; later
checkpoints sharpened fur and eyes. FID-5k over guidance and steps as in Finding 5; guidance above 2 got
worse. The copy check found no copies. Published the page.

### Round 4 — faces (2026-11-07 to 08)

Oskar asked for other subjects; faces were picked for the strongest demonstration. CelebA's two labels
give four classes. The account allowed two A100s at a time and the other one was busy, so the face run
waited for the animal evaluation on the same VM; launched beside it, it ran out of GPU memory. 60,000
steps in 3.9 hours. FID-5k as in Finding 7; 48 steps gave the largest gain of any setting.

### Round 5 — steering (2026-11-08)

Oskar: the page is "interesting for two seconds" but "not very compelling when there's no way to steer the
generation". Added start-from-a-picture (upload, sketch or reuse a result, with a strength), a paint-over
mask that redoes only the marked area, and class blending, all in the sampler. In the UI check, redoing a
marked strip of fur changed it by 3.4 levels per pixel on average and the unmarked part by 0.15: the
surrounding fur leaves the model little choice, so the redone strip looks much like the old one;
marking the eyes or a whole head gives visibly different results.

### Round 6 — distillation (2026-12-19)

Oskar asked for a 1–4 step student by adversarial distillation, DMD2-style with the GAN head built from
magnitude-preserving layers and ADA, on free Kaggle GPUs first and Modal only if needed. The 300-step pilot
ran every stage (FID-1k: student 33.1, 21.1 and 21.2 at 1, 2 and 4 steps; teacher 16.5) and its Mac run
matched PyTorch. Two 2.5-hour legs from the pilot compared the default settings (A1) with a stronger GAN
term and doubled learning rates (B1); B1 won (Finding 10) and B2 continued it, ending below the teacher
(Finding 9). Modal was never needed.

### Round 7 — upsampler (2026-12-19)

Oskar: "Can we make the images larger?" He picked a separate 64→256 upsampler over a larger diffusion
model. A 2,298-step Kaggle pilot reached LPIPS 0.112, and a 2-hour leg continued it to 15,748 steps and
0.094 (Finding 12). In parallel, `wgsl-conv-train` trained the same network with L1 alone on Oskar's Mac
in the browser, as a test of training on the GPU bridge: 30,000 steps at about 200 ms each.

### Round 8 — the page: Fast, Size, Live (2026-12-19)

The page gained the student (Speed: Standard or Fast, with 1, 2 or 4 steps) and the upsampler (Size), and
`bridge/demo_job.js` ran the page's modules from the live site on the Mac (Findings 11 and 13). Headless
Chromium's software WebGPU here loses the device on this page, the version from before these changes
included, so the Mac is the only check of the page's GPU path. After seeing it, Oskar: "Well that was
boring." Live mode followed (Finding 14).

### Round 9 — Words, a tag-conditioned model trained in the browser (2026-12-20)

Oskar asked for text to image, limited, then for an autocomplete that only offers words in the corpus. Gemini
3.5 Flash-Lite tagged every photo into fixed slots ($5.36 measured at the AI Gateway). The page's sampler already
sums weighted class rows, so a tag model needed no new kernels to run, only to train: webgpu-kit v0.5.0 to
v0.7.0 added the U-Net's missing backward kernels, and `web/train/` trains the whole 23.2M-parameter network in
a browser tab, matching torch to 1.8e-7 per step over 10 steps (`run/tag_check.mjs`). On the Mac it ran eleven
25-minute bridge jobs. Three mistakes cost most of the day: the tag rows started at zero and at the network's
learning rate (1e-4) barely moved, so they got their own (kit `adamw_seg`, then 1e-2); the tab's cached
session kept the trainer built by an older job's code, so the new rate first had no effect; and the bucket's
r2.dev address rate-limited the Mac, so models and data now come through the model-packs Worker. Oskar called
the polishing "polishing a turd" and set a budget of three more runs; the result is Finding 15.
