#!/usr/bin/env python3
"""Merge round-2 runs: average their dense LoRA deltas and heads (a weight soup), or their output probabilities
(an ensemble, the control jina-decision-v1 reports losing to the merge).

    python3 soup.py NAME TAG [TAG ...] [--weights 1,1,1]

The merged delta is scaled by a shrink factor chosen on validation tier cross-entropy from {0.5, 0.75, 1, 1.25};
the choice is recorded. Writes out/ettin_soup-NAME_e0.json and out/ettin_ens-NAME_e0.json.
"""
import argparse, glob, json, math, sys
import numpy as np
import torch
from huggingface_hub import snapshot_download

_argv, sys.argv = sys.argv, sys.argv[:1]
import ettin as E  # noqa: E402
sys.argv = _argv
from common import HERE, load, is_test  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("name")
ap.add_argument("tags", nargs="+")
ap.add_argument("--weights", default=None)
args = ap.parse_args()
torch.set_num_threads(4)
W = [float(x) for x in args.weights.split(",")] if args.weights else [1.0] * len(args.tags)
W = [w / sum(W) for w in W]
states = [torch.load(HERE / "out" / f"state_{t}.pt") for t in args.tags]
base = states[0]["args"]["base"]
assert all(s["args"]["base"] == base for s in states)


def last(tag):
    fs = sorted(glob.glob(str(HERE / "out" / f"ettin_{tag}_e*.json")), key=lambda p: int(p.rsplit("_e", 1)[1][:-5]))
    return json.load(open(fs[-1]))


def tier_ce(rows, data):
    g = {(e["id"], e["q"]): e["gold"] for e in data}
    v = [(g[(r["id"], r["q"])], r["p"]) for r in rows if r["q"] == "tier"]
    return float(np.mean([-sum(a * math.log(max(b, 1e-9)) for a, b in zip(gg, p)) for gg, p in v]))


path = snapshot_download(base, allow_patterns=["*.json", "*.bin", "*.safetensors"])
tok = E.Enc(path)
T = [t for t in load() if t.get("opus") and t.get("jev") and "tier" in t["jev"] and "effort" in t["jev"]]
tr = [t for t in T if not is_test(t)]
cut = sorted(t["ts"] for t in tr)[int(len(tr) * 0.8)]
data = {"val": E.examples([t for t in tr if t["ts"] >= cut]), "test": E.examples([t for t in T if is_test(t)])}
for v in data.values():
    for e in v:
        e["ids"], e["pos"] = tok.build(e)

# the ensemble: mean of the members' final-epoch probabilities
runs = [last(t) for t in args.tags]
ens = {"epoch": 0, "members": args.tags}
for split in ("val", "test"):
    ens[split] = [{"id": r0["id"], "q": r0["q"], "p": np.sum([w * np.array(r[split][i]["p"]) for w, r in zip(W, runs)], 0).tolist()}
                  for i, r0 in enumerate(runs[0][split])]
ens["val_tier_ce"] = tier_ce(ens["val"], data["val"])
json.dump(ens, open(HERE / "out" / f"ettin_ens-{args.name}_e0.json", "w"))

# the soup
keys = set().union(*(s["delta"] for s in states))
delta = {k: sum(w * s["delta"].get(k, 0) for w, s in zip(W, states)) for k in keys}
head = {k: sum(w * s["head"][k] for w, s in zip(W, states)) for k in states[0]["head"]}
best = None
for shrink in (0.5, 0.75, 1.0, 1.25):
    model = E.Decider(path)
    model.head.load_state_dict(head)
    with torch.no_grad():
        for k, d in delta.items():
            model.enc.get_submodule(k).weight += shrink * d
    res = {"epoch": 0, "members": args.tags, "weights": W, "shrink": shrink}
    for split in ("val", "test"):
        pr = E.predict(model, data[split], tok.pad)
        res[split] = [{"id": e["id"], "q": e["q"], "p": p} for e, p in zip(data[split], pr)]
    res["val_tier_ce"] = tier_ce(res["val"], data["val"])
    print(f"soup {args.name} shrink {shrink}: val tier CE {res['val_tier_ce']:.4f}", flush=True)
    if best is None or res["val_tier_ce"] < best["val_tier_ce"]:
        best = res
print(f"soup {args.name}: shrink {best['shrink']} chosen; ensemble val tier CE {ens['val_tier_ce']:.4f}")
json.dump(best, open(HERE / "out" / f"ettin_soup-{args.name}_e0.json", "w"))
