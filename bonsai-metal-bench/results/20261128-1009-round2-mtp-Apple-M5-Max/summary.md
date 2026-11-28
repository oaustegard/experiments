# Task 3: where the MTP gain goes

Fork commit 43f31f400c, PQ2_0-mtp, round-1 prompts, 2 rounds. No-drafting runs (tok/s): off-0 44.86, off-1 44.48, off-2 45.04, off-3 44.97, off-4 45.35, off-5 44.55, off-6 45.22. Each setting's speedup is against the mean of the no-drafting run before it and the one after it. Env vars present in the fork: {'GGML_METAL_PQ2_COEF': True, 'LLAMA_MTP_PREFILL_LEAN': True, 'GGML_METAL_SSM_CONV_ROWS': True}.

Verify cost = tokens per step / speedup; 1.0 means verifying is free. Tokens per step = tokens / (tokens - accepted drafts).

| setting | decode tok/s | speedup | draft_n | accepted | acceptance | tokens/step | verify cost | prefill 8K |
|---|---|---|---|---|---|---|---|---|
| off-0 | 44.86 | 1.000 | | | | | | 672.4 |
| n1-p0.6 | 54.77 | 1.226 | 1834 | 1678 | 0.915 | 1.749 | 1.43 | 684.8 |
| off-1 | 44.48 | 1.000 | | | | | | 619.8 |
| n1-p0.6+GGML_METAL_PQ2_COEF | 61.59 | 1.376 | 1834 | 1678 | 0.915 | 1.749 | 1.27 | 668.1 |
| off-2 | 45.04 | 1.000 | | | | | | 636.2 |
| n3-p0.6 (GPU shared) | 67.55 | 1.501 | 2840 | 2362 | 0.832 | 2.518 | 1.68 | 672.6 |
| off-3 | 44.97 | 1.000 | | | | | | 644.6 |
| n3-p0.6+GGML_METAL_PQ2_COEF | 57.63 | 1.276 | 2842 | 2362 | 0.831 | 2.518 | 1.97 | 688.1 |
| off-4 | 45.35 | 1.000 | | | | | | 651.8 |
| n3-p0.6+all | 57.16 | 1.272 | 2842 | 2362 | 0.831 | 2.518 | 1.98 | 693.0 |
| off-5 | 44.55 | 1.000 | | | | | | 667.9 |
| n1-p0.6#2 (GPU shared) | 53.54 | 1.193 | 1834 | 1678 | 0.915 | 1.749 | 1.47 | 649.5 |
| off-6 | 45.22 | 1.000 | | | | | | 674.3 |

Best setting: **n3-p0.6**, 1.501x its adjacent no-drafting runs (67.55 tok/s).
