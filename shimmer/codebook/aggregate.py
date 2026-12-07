"""Collect results/perq/*.npz into results/grid.json: means, deltas vs stock, paired bootstrap CIs (eval/common.py)."""
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "eval"))
import common as Cm  # noqa: E402

PERQ = HERE / "results" / "perq"
DS = ["scifact", "nfcorpus", "fiqa", "arguana"]
VARS = ["full", "pruned", "iso"]
WIN = "n15_c0.2_h"  # winner: jargon variants built on it are compared with it, the others with stock


def load(name, suite):
    f = PERQ / f"{name}.{suite}.npz"
    return {k: v for k, v in np.load(f, allow_pickle=True).items()} if f.exists() else None


def agg(name, ref="stock", suites=("beir", "muninn", "site")):
    out = {}
    for s in suites:
        z, r = load(name, s), load(ref, s)
        if z is None or r is None:
            continue
        for v in VARS:
            rv = "full" if v == "iso" else v  # iso is compared with stock's unpruned index: the same size
            if s == "beir":
                if f"beir/{DS[0]}/{v}/ndcg10" not in z:
                    continue
                idx = {d: Cm.boot_idx(len(z[f"beir/{d}/{v}/ndcg10"])) for d in DS}
                for m in ("ndcg10", "r100"):
                    dl = {d: z[f"beir/{d}/{v}/{m}"] - r[f"beir/{d}/{rv}/{m}"] for d in DS}
                    ci = Cm.macro_paired_ci(dl, idx)
                    out[f"beir/macro/{v}/{m}"] = {"mean": Cm.r4(np.mean([z[f"beir/{d}/{v}/{m}"].mean() for d in DS])), **{k: Cm.r4(x) for k, x in ci.items()}}
                    for d in DS:
                        out[f"beir/{d}/{v}/{m}"] = Cm.r4(z[f"beir/{d}/{v}/{m}"].mean())
                for d in DS:
                    for k in ("full", "pruned", "iso"):
                        key = f"info/beir/{d}/{k}"
                        if key in z:
                            out[f"postings/beir/{d}/{k}"] = Cm.r4(float(z[key]))
            elif s == "muninn":
                for q in ("free", "reworded"):
                    for m in ("mrr10", "hit5"):
                        key = f"muninn/{q}/{v}/{m}"
                        if key not in z:
                            continue
                        idx = Cm.boot_idx(len(z[key]))
                        ci = Cm.paired_ci(z[key] - r[key.replace(f"/{v}/", f"/{rv}/")], idx)
                        out[key] = {"mean": Cm.r4(z[key].mean()), **{k: Cm.r4(x) for k, x in ci.items()}}
                if f"info/muninn/{v}" in z:
                    out[f"postings/muninn/{v}"] = Cm.r4(float(z[f"info/muninn/{v}"]))
            else:
                kinds = z["site/kind"]
                for kd in ["all"] + sorted(set(kinds.tolist())):
                    msk = np.ones(len(kinds), bool) if kd == "all" else kinds == kd
                    for m in ("mrr10", "hit5"):
                        key = f"site/{v}/{m}"
                        if key not in z:
                            continue
                        a, b = z[key][msk], r[key.replace(f"/{v}/", f"/{rv}/")][msk]
                        ci = Cm.paired_ci(a - b, Cm.boot_idx(len(a)))
                        out[f"site/{kd}/{v}/{m}"] = {"mean": Cm.r4(a.mean()), **{k: Cm.r4(x) for k, x in ci.items()}}
                if f"info/site/{v}" in z:
                    out[f"postings/site/{v}"] = Cm.r4(float(z[f"info/site/{v}"]))
    return out


def main():
    names = sorted({p.name.rsplit(".", 2)[0] for p in PERQ.glob("*.npz")})
    res = {n: agg(n, ref=WIN if n.startswith('j_w_') else 'stock') for n in names}
    (HERE / "results" / "grid.json").write_text(json.dumps(res, indent=1))
    return res


if __name__ == "__main__":
    res = main()
    for v in ("pruned", "iso", "full"):
        print(f"--- {v}: BEIR macro nDCG d [ci] | muninn reworded mrr d [ci] | free d | postings muninn")
        rows = []
        for n, r in res.items():
            b, w, f = r.get(f"beir/macro/{v}/ndcg10"), r.get(f"muninn/reworded/{v}/mrr10"), r.get(f"muninn/free/{v}/mrr10")
            if b and w and f:
                rows.append((w["d"], n, b, w, f, r.get(f"postings/muninn/{v}")))
        for _, n, b, w, f, p in sorted(rows, reverse=True):
            print(f"{n:14s} beir {b['mean']:.4f} {b['d']:+.4f} [{b['lo']:+.4f},{b['hi']:+.4f}] | rew {w['mean']:.4f} {w['d']:+.4f} [{w['lo']:+.4f},{w['hi']:+.4f}] | free {f['d']:+.4f} | {p}")
