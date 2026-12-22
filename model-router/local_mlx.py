#!/usr/bin/env python3
"""The same readout with MLX, the runtime jev-mlx uses, on the token ids local_prompts.py wrote. Runs on a Mac's GPU
or, with `pip install "mlx[cpu]" mlx-lm`, on a Linux CPU; there it is the reference for the WebGPU numbers.

    python3 local_mlx.py DIR OUT.npz [--model mlx-community/Qwen3.5-0.8B-4bit] [--limit 20] [--variants abcd,dcba]
"""
import argparse, copy, json, time
from pathlib import Path
import numpy as np
import mlx.core as mx
from mlx_lm import load
from mlx_lm.models.cache import make_prompt_cache

a = argparse.ArgumentParser()
a.add_argument("dir", type=Path); a.add_argument("out"); a.add_argument("--limit", type=int)
a.add_argument("--model", default="mlx-community/Qwen3.5-0.8B-4bit"); a.add_argument("--variants")
o = a.parse_args()
ids, off, meta = np.load(o.dir / "ids.npy"), np.load(o.dir / "off.npy"), json.loads((o.dir / "meta.json").read_text())
model, _ = load(o.model)
n, res = min(o.limit or 10**9, len(off) - 1), {}
for v in o.variants.split(",") if o.variants else meta["variants"]:
    m, lp, ms = meta["variants"][v], np.zeros((n, 4), np.float32), np.zeros(n, np.float32)
    base = make_prompt_cache(model)
    mx.eval(model(mx.array([m["prefix"]]), cache=base), [c.state for c in base])
    for i in range(n):
        t0 = time.perf_counter()
        z = model(mx.array(ids[off[i]:off[i + 1]].astype(np.int32))[None], cache=copy.deepcopy(base))[0, -1].astype(mx.float32)
        z = np.array(z - mx.logsumexp(z))
        ms[i] = 1000 * (time.perf_counter() - t0)
        lp[i] = z[m["letters"]]
    res["lp_" + v], res["ms_" + v] = lp, ms
    print(v, "mean ms", ms.mean(), "letter mass", np.exp(lp).sum(1).mean(), flush=True)
np.savez(o.out, **res)
