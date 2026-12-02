# Unlimited-SVG: an image-to-SVG model that draws in painting order

[baidu/Unlimited-SVG](https://huggingface.co/baidu/Unlimited-SVG) (released 2026-12-01, MIT) is DeepSeek-OCR retrained to write
SVG source instead of text. It is a 3B mixture-of-experts model: each token passes through only a few of its expert sub-networks, about 0.5B parameters active per token. Baidu has
published no paper, benchmarks or training details yet. This experiment runs it on a chart and on Starry Night to see
what the SVG looks like, how fast it is on a free-tier GPU, and whether the order it writes shapes in could replace the
paint-order heuristic in [`svg-timeline`](../svg-timeline/README.md).

## Answer

Is the output usable, and is the order shapes are written in a usable paint order? On the two images tried, yes to
both, with errors in the details.

On a matplotlib chart it wrote a 1,058-token SVG <!-- @evidence[[results/runs.json#chart.tokens]] --> in eight named
groups with real `<text>`. Layout, ticks and labels match; the values drift slightly (Finding 4).

On Starry Night, sampled at temperature 0.6, it hit the 20,000-token cap while writing its last group, so the shapes
counted here come from output that was cut off and closed by a script. It reinterprets the painting rather than tracing it:
235 drawn shapes <!-- @evidence[[results/runs.json#starry.drawable]] --> with patterns for brushwork, about 42 KB <!-- @evidence[[results/runs.json#starry.svg_kb]] --> in all. Its named groups arrive in a painter's order: sky, moon,
stars, hills, town, cypress, foreground highlights. Fading each shape in, in document order, gives a 27-second
build-up that gzips to 17,697 bytes <!-- @evidence[[results/runs.json#animated.gz_bytes]] -->
and keeps the browser's animation-frame callbacks at 59–60 per second in headless Chromium at 1024×640 (minimum 59 <!-- @evidence[[results/runs.json#animated.buildup_fps_min]] -->).

Speed is the cost. On a Colab T4 it generated 19–24 tokens per second (23.9 on the painting <!-- @evidence[[results/runs.json#starry.tok_per_s]] -->),
so the painting took 14 minutes. Faster GPUs are untested. More images and samples would show whether the ordering holds generally.

## Findings

1. The write order works as a paint order without any reordering. Background and sky come first, then the town and
   the cypress, with foreground highlights last (`out/starry_night_t0.6_order.jpg` shows the SVG cut off at
   10/25/50/75/100% of its shapes; `out/starry_frames.jpg` shows the animation at 4, 10, 18 and 29 s).
2. With this few shapes, each can carry its own CSS animation. With 235 of them, animation-frame callbacks stayed at 59–60 per second throughout the build-up
   (minimum 59 <!-- @evidence[[results/runs.json#animated.buildup_fps_min]] -->). For scale, `svg-timeline` traced the same
   painting into 4,751 shapes and reported 1–7 fps animated one by one and 20–55 fps batched into 76 groups, but it
   measured on SwiftShader at four points in a loop that also faded and blurred, so the numbers are not like-for-like.
   Its paint order was a heuristic built from shape size and a left-to-right sweep.
3. The model reinterprets rather than traces. The swirls, stars and cypress are redrawn as flat stylised shapes, the
   palette shifts towards teal, the town is blocky, the second spire is missing, and the cypress group is labelled
   `large-left-spire`. Left: original, right: the model's SVG (`out/starry_compare.jpg`).
4. Charts come out as structured, editable SVG, but the data drifts: a duplicate point (12, between 2025 and 2026) in
   the line series, a last value of 16 instead of 15, the legend's line sample overlapping the Rides swatch, small bar-height errors. Left: input, right: SVG (`out/chart_compare.png`).
5. On a T4, generation runs at 19.3–23.9 tok/s <!-- @evidence[[results/runs.json#chart.tok_per_s]] -->, and the
   painting did not finish within 20,000 tokens <!-- @evidence[[results/runs.json#starry.tokens]] -->. Trimming to the
   last complete element and closing the open tags gave valid SVG.
6. A 25M-parameter depth model predicts the order almost exactly. Depth Anything V2 Small ranks the model's named
   groups by median nearness with Spearman ρ = 0.928 <!-- @evidence[[results/depth_order.json#spearman_order_vs_nearness]] -->
   against the order they were written (15 groups, one painting; the sky groups tie as farthest). The model also lays
   full-canvas pattern "glazes" (`paint-fibres`, `moon-etching`) inside object groups, which are texture passes rather
   than objects (`depth_order.py`, `group_masks.js`).
7. Neither published inference recipe fits a 15 GB T4 as written. One fix to the weights-file loader and one to the
   image encoder's attention are needed (see Method).

## Method

- **Hardware:** Colab T4, the only GPU the account could get that day. L4, A100 and G4 returned 503 and H100 was not
  entitled. The model ships in bf16 (bfloat16), which the T4 has no hardware support for; PyTorch emulates it. The software was transformers 4.46.3, tokenizers 0.20.3, Colab's torch
  2.14.1, HF `generate` and eager attention.
- **Input:** each image was padded to 2048×2048 on gray, as in the model card. The prompt was `<image> SVG:` and the
  limit was `max_new_tokens=20000`. The chart ran greedy (temperature 0, always the most likely token) and Starry Night ran at temperature 0.6, following the card's
  advice for natural images.
- **Fix 1, weights metadata:** the published `model-00001-of-000001.safetensors` has no `__metadata__`, so
  transformers 4.46 crashes on `metadata.get("format")`. The model card works around this by loading the whole state
  dict into RAM. `run.py` instead wraps `transformers.modeling_utils.safe_open` so that it reports `{"format": "pt"}`.
- **Fix 2, encoder memory:** the image encoder starts with SAM (Meta's Segment Anything vision transformer). Its global-attention layers build a dense relative-position bias over
  128×128 = 16,384 tokens. That allocation is 16,384² × 4 bytes × 12 heads = 12 GiB <!-- @evidence[[results/runs.json#sam_global_attn_dense_bias_gib]] -->
  and runs out of memory on a T4. `run.py` patches `Attention.forward` to build the bias and run attention (`scaled_dot_product_attention`)
  in chunks of 2,048 query rows. The maths is unchanged.
- **Analysis:** `analyze.js` counts elements and renders the SVG cut off at 10/25/50/75/100% of its drawn elements in
  document order. `animate.py` gives each drawn element a CSS fade with a delay proportional to its index, and
  `frames.js` captures frames. `fps.js` counts animation frames in 2-second windows across the build-up. `animate.py`
  also crops the square canvas back to Starry Night's 1024×640 frame, so it needs editing for other aspect ratios.

Re-run: start a Colab GPU session, upload `run.py` and the images to `/content`, `pip install transformers==4.46.3
tokenizers==0.20.3 einops addict easydict`, then `python run.py bf16`. The two JS scripts need Node with Playwright and Chromium. Then run `node analyze.js out/X.svg out` and `python3 animate.py out/X.svg out/X_animated.svg`.

## Log

### 2026-12-02 — first look

Oskar Austegard, who runs this repo, shared the model card as "a literal interpretation" of `svg-timeline`, an earlier experiment that made a traced Starry Night paint itself. The model card, the project site and
the GitHub repo give the architecture and inference scripts only: no training data, no benchmarks, and a technical
report marked "coming soon". Two Colab attempts failed, first on the safetensors metadata and then with a 12 GiB OOM in
SAM. The third run completed both images. The chart took 55 s. Starry Night took 838 s and stopped at the cap while
writing its last group, `foreground-stone-highlights`. The emission-order animation was built and measured afterwards.
Total GPU time was about 30 minutes on a T4.

### 2026-12-02 — can small models stand in for it?

Oskar asked whether the much smaller in-browser diffusion models could form a hybrid with it. Measured first where the
painting's 42,595 characters go: 6% to `<defs>` (gradients and patterns), the rest to object outlines spread fairly
evenly across 16 groups (13% each for the sky currents and the cypress). Offloading texture would therefore save little
generation time. The model's distinctive contribution is its paint order, so the question became whether a small model
reproduces that order. `depth_order.py` rasterises each group (glazes excluded), takes the median Depth Anything V2
Small nearness under it, and correlates with write order: ρ = 0.928, p < 0.0001, n = 15. The first pass gave ρ = 0.74
because three groups contained full-canvas pattern overlays that made their masks cover everything.
