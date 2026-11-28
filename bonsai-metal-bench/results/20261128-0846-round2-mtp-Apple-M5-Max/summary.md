# Task 3: where the MTP gain goes

Fork commit 43f31f400c, PQ2_0-mtp, round-1 prompts, 2 rounds. No-drafting runs (tok/s): off-0 44.63, off-1 44.26, off-2 43.97, off-3 44.9, off-4 44.57, off-5 44.89. Each setting's speedup is against the mean of the no-drafting run before it and the one after it. Env vars present in the fork: {'GGML_METAL_PQ2_COEF': True, 'LLAMA_MTP_PREFILL_LEAN': True, 'GGML_METAL_SSM_CONV_ROWS': True}.

Verify cost = tokens per step / speedup; 1.0 means verifying is free. Tokens per step = tokens / (tokens - accepted drafts).

| setting | decode tok/s | speedup | draft_n | accepted | acceptance | tokens/step | verify cost | prefill 8K |
|---|---|---|---|---|---|---|---|---|
| off-0 | 44.63 | 1.000 | | | | | | 648.0 |
| n1-p0.6 | 55.59 | 1.246 | 1834 | 1678 | 0.915 | 1.749 | 1.40 | 696.4 |
| n2-p0.6 | 61.46 | 1.389 | 2506 | 2164 | 0.864 | 2.234 | 1.61 | 689.2 |
| off-1 | 44.26 | 1.000 | | | | | | 680.2 |
| n3-p0.6 | 66.15 | 1.495 | 2840 | 2362 | 0.832 | 2.518 | 1.68 | 690.8 |
| n1-p0.3 | 55.01 | 1.251 | 2116 | 1762 | 0.833 | 1.817 | 1.45 | 687.3 |
| off-2 | 43.97 | 1.000 | | | | | | 662.4 |
| n2-p0.3 | 62.49 | 1.421 | 3078 | 2308 | 0.750 | 2.434 | 1.71 | 682.1 |
| n3-p0.3 | 67.92 | 1.513 | 3860 | 2534 | 0.656 | 2.831 | 1.87 | 647.1 |
| off-3 | 44.9 | 1.000 | | | | | | 637.7 |
| n1-p0.6+GGML_METAL_PQ2_COEF | 62.18 | 1.385 | 1834 | 1678 | 0.915 | 1.749 | 1.26 | 647.7 |
| n1-p0.6+LLAMA_MTP_PREFILL_LEAN (GPU shared) | 31.19 | 0.700 | 1834 | 1678 | 0.915 | 1.749 | 2.50 | 576.6 |
| off-4 | 44.57 | 1.000 | | | | | | 631.1 |
| n1-p0.6+GGML_METAL_SSM_CONV_ROWS | 55.02 | 1.234 | 1834 | 1678 | 0.915 | 1.749 | 1.42 | 630.6 |
| n1-p0.6+all | 62.23 | 1.386 | 1834 | 1678 | 0.915 | 1.749 | 1.26 | 693.0 |
| off-5 | 44.89 | 1.000 | | | | | | 649.2 |

Best setting: **n3-p0.3**, 1.513x its adjacent no-drafting runs (67.92 tok/s).
