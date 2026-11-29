# Task 4: does 8-bit KV pay at long context?

Fork commit 43f31f400c, PQ2_0, `llama-bench -p 0 -n 128 -r 2`, decode tok/s by depth. Predicted gain is the roofline bytes ratio (file + GDN state + 64 KiB x depth of KV).

| depth | f16 | q8_0 | f16 (again) | measured gain | predicted gain | f16 drift |
|---|---|---|---|---|---|---|
| 0 | 47.7 | 46.6 | 48.4 | -2.3% | +0.0% | +1.4% |
| 8192 | 43.4 | 43.1 | 44.1 | -0.8% | +3.2% | +1.6% |
| 32768 | 32.2 | 34.8 | 35.1 | +8.1% | +11.6% | +8.8% |
| 65536 | 30.2 | 29.0 | 29.7 | -4.1% | +20.5% | -1.6% |

Warnings printed with q8_0 KV: none
