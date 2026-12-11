"""Share of CPU time per component of the Hugging Face ModernBertModel, from forward hooks.

    python3 run/hf_hooks.py --tag xeon4         # writes results/hf_hooks_<tag>.json
"""
import argparse
import json
import statistics as st
import time

import torch
from bench import OUT, load_items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    a = ap.parse_args()
    d, items = load_items()
    acc = {}

    def reg(m, name):
        m.register_forward_pre_hook(lambda m, i: setattr(m, "_t0", time.perf_counter()))
        m.register_forward_hook(lambda m, i, o: acc.__setitem__(name, acc.get(name, 0) + time.perf_counter() - m._t0))

    every = d.enc.config.global_attn_every_n_layers
    reg(d.enc.embeddings, "embeddings")
    reg(d.enc.final_norm, "norms")
    for i, L in enumerate(d.enc.layers):
        reg(L.attn, "attention_global" if i % every == 0 else "attention_local")
        reg(L.attn_norm, "norms")
        reg(L.mlp_norm, "norms")
        reg(L.mlp, "mlp")
    res = {}
    for t in (1, 4):
        torch.set_num_threads(t)
        with torch.no_grad():
            for it in items[:25]:
                d.enc(input_ids=torch.tensor([it["ids"]]))
            acc.clear()
            ts = []
            for it in items * 2:
                x = torch.tensor([it["ids"]])
                t0 = time.perf_counter()
                d.enc(input_ids=x)
                ts.append(time.perf_counter() - t0)
        T = sum(ts)
        share = {k: round(100 * v / T, 1) for k, v in sorted(acc.items(), key=lambda kv: -kv[1])}
        share["other"] = round(100 * (T - sum(acc.values())) / T, 1)
        res[f"threads_{t}"] = {"ms_median": round(st.median(ts) * 1e3, 2), "percent": share}
        print(t, json.dumps(res[f"threads_{t}"]), flush=True)
    (OUT / f"hf_hooks_{a.tag}.json").write_text(json.dumps(res, indent=1) + "\n")


if __name__ == "__main__":
    main()
