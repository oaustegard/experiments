"""Round 3: before Sky Labeler ships the shared head, check it where users train: a label of their own with a few
dozen answers, not the 782 posts of Rounds 1 and 2.

    python3 -I run/small_n.py --label sarcasm --seed 0 --n 32 [--arms lib8,lib2,loo-frozen,loo-init] [--threads 1]

A simulated user answers n posts drawn at random from the train and validation splits (no oversampling: a user's
answers come as they come), and 15% of them are held for validation, as the extension's splitCases does. The run
uses the extension's recipe (10 epochs, LoRA lr 5e-4, head 1.6x, wd 0.01, 6% warmup, linear decay, clip 1.0,
batch 16, best epoch by validation KL) and is scored on the 224-post test split. Arms:
  lib8       : today's start. The mean of the 7 library spikes the extension merges, cut to rank 8 by SVD, with
               their heads averaged; LoRA and head both train (Sky Labeler 0.4.0 and the creator page).
  lib2       : the same start cut to rank 2 (the creator page at rank 2).
  loo-frozen : the head from Round 2 that never saw this label, frozen, and a fresh rank-2 LoRA (A kaiming, B zero):
               a new label on the shared head, 90 KB.
  loo-init   : the same head as a starting point that trains, with a fresh rank-2 LoRA: a new label that keeps a
               head of its own.
The leave-one-out heads are results/shared/heads/loo-<label>-s<seed>.pt, so the head has never seen the label.
Writes results/small/<label>-n<n>-s<seed>.json.
"""
import argparse
import json
import math
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import nested as N  # noqa: E402
from nested import BASE31, EXP, HERE, SCALE, Decider, add_lora, load_data, score  # noqa: E402

LIB = EXP / "adapter-library" / "web" / "models"
# the spikes Sky Labeler 0.4.0 merges for its start (core.js LIBRARY)
LIBRARY = ["workflows/agent_trace_observability", "workflows/customer_service", "workflows/invoice_processing",
           "workflows/security_incidents", "everyday/transactions", "everyday/emails", "everyday/reviews"]
MODS = [("attn.Wqkv", "Wqkv"), ("attn.Wo", "Wo"), ("mlp.Wi", "Wi"), ("mlp.Wo", "Wo_mlp")]
OUT = HERE / "results" / "small"


def read_spike(path):
    sm = json.loads(path.with_suffix(".json").read_text())
    sb = path.with_suffix(".bin").read_bytes()
    t = lambda r: torch.from_numpy(np.frombuffer(sb, dtype=np.float16, count=r["length"] // 2, offset=r["offset"])
                                   .reshape(r["dims"]).astype(np.float32))
    return sm, t


def library_start(r, n_layers):
    """creator.js mergeSpikes + backends.js truncateRank in torch: per module the mean of the spikes' deltas
    (packed B carries the scale), cut to rank r by SVD and split sqrt(S) each way; heads averaged."""
    spikes = [read_spike(LIB / f"{k.split('/')[0]}/spikes/{k.split('/')[1]}") for k in LIBRARY]
    st = {}
    for i in range(n_layers):
        for mod, key in MODS:
            d = sum(t(sm["layers"][i][key]["B"]) @ t(sm["layers"][i][key]["A"]) for sm, t in spikes) / len(spikes)
            U, S, Vh = torch.linalg.svd(d, full_matrices=False)
            s = S[:r].sqrt()
            st[f"layers.{i}.{mod}.A"] = s[:, None] * Vh[:r]
            st[f"layers.{i}.{mod}.B"] = (U[:, :r] * s) / SCALE      # the torch module applies SCALE itself
    avg = lambda key: sum(t(sm["head"][key]) for sm, t in spikes) / len(spikes)
    st["head.0.weight"], st["head.0.bias"] = avg("w0"), avg("b0")
    st["head.2.weight"], st["head.2.bias"] = avg("ln_w"), avg("ln_b")
    st["head.3.weight"] = avg("w1").reshape(1, -1)
    st["head.3.bias"] = torch.tensor([sum(sm["head"]["b1"] for sm, _ in spikes) / len(spikes)])
    return st


def sample(label, t, pool, n, seed):
    """n answers from the pool, at least two different answers (the extension's trainable() rule) among the
    training part, then 15% held for validation."""
    for k in range(100):
        rng = random.Random(f"{label}-{n}-{seed}-{k}")
        pick = rng.sample(pool, n)
        nv = max(1, round(0.15 * n))
        va, tr = pick[:nv], pick[nv:]
        kinds = {tuple(e["answer"]) for e in tr}
        if len(kinds) >= 2 and (t["type"] != "noul" or any(e["answer"][0] == "true" for e in tr)):
            return tr, va, k
    raise RuntimeError("no usable sample")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--label", required=True)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--n", type=int, required=True)
    ap.add_argument("--arms", default="lib8,lib2,loo-frozen,loo-init")
    ap.add_argument("--epochs", type=int, default=10)
    ap.add_argument("--threads", type=int, default=0)
    a = ap.parse_args()
    if a.threads:
        torch.set_num_threads(a.threads)
    man, wb = json.loads((BASE31 / "manifest.json").read_text()), (BASE31 / "weights.bin").read_bytes()
    tok = N.Enc(BASE31 / "tokenizer.json")
    pad = tok.tok.token_to_id("[PAD]")
    t, tr_full, va_full, te, rep = load_data(a.label, tok)
    pool = {e["id"]: e for e in tr_full + va_full}   # the oversampled yes posts collapse back to one copy
    tr, va, resample = sample(a.label, t, sorted(pool.values(), key=lambda e: e["id"]), a.n, a.seed)
    OUT.mkdir(parents=True, exist_ok=True)
    out_f = OUT / f"{a.label}-n{a.n}-s{a.seed}.json"
    res = json.loads(out_f.read_text()) if out_f.exists() else {"label": a.label, "n": a.n, "seed": a.seed, "arms": {}}
    res.update({"n_train": len(tr), "n_val": len(va), "n_test": len(te), "resample": resample,
                "n_yes_train": sum(e["answer"][0] == "true" for e in tr) if t["type"] == "noul" else None})
    nl = len(man["layers"])
    for arm in a.arms.split(","):
        t0 = time.time()
        torch.manual_seed(a.seed)
        R = 8 if arm == "lib8" else 2
        model = add_lora(Decider(man, wb), R)
        if arm.startswith("lib"):
            N.load_at(model, library_start(R, nl), R)
        else:
            model.head.load_state_dict(torch.load(HERE / "results" / "shared" / "heads" / f"loo-{a.label}-s{a.seed}.pt"))
            if arm == "loo-frozen":
                for p in model.head.parameters():
                    p.requires_grad_(False)
        head0 = {k: v.clone() for k, v in model.head.state_dict().items()}
        start = score(t, te, N.predict(model, te, pad))["value"]
        info = N.train(model, tr, va, a.epochs, a.seed, pad, nested=False)
        if arm == "loo-frozen":
            assert all(torch.equal(head0[k], v) for k, v in model.head.state_dict().items()), "head moved"
        sc = score(t, te, N.predict(model, te, pad))
        res["arms"][arm] = {**sc, "start": start, "rank": R, "best_epoch": info["best_epoch"], "steps": info["steps"],
                            "log": info["log"], "sec": round(time.time() - t0, 1)}
        print(f"[{a.label} n{a.n} s{a.seed}] {arm}: {sc['metric']} {sc['value']:.4f} (start {start:.4f}) "
              f"best ep {info['best_epoch']} {time.time() - t0:.0f}s", flush=True)
        out_f.write_text(json.dumps(res, indent=1) + "\n")
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
