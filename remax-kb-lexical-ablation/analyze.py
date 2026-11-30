"""Paired bootstraps of every arm against L0 and the PLAN.md decision rule.

    python3 analyze.py      # reads results/scores.json and per_query_scores.npz, writes results/summary.json
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent
SETS = ["skills", "muninn", "muninn_hard", "scifact", "nfcorpus"]
ARMS = ["L1", "L2", "L3", "L4", "L5"]
MODES = ["alone", "rrf", "w07"]


def boot(a, b, n=10000, seed=0):
    d = np.asarray(a, float) - np.asarray(b, float)
    idx = np.random.default_rng(seed).integers(0, len(d), size=(n, len(d)))
    m = d[idx].mean(1)
    lo, hi = np.percentile(m, [2.5, 97.5])
    return {"diff": round(float(100 * d.mean()), 1), "lo": round(float(100 * lo), 1), "hi": round(float(100 * hi), 1)}


def main() -> None:
    scores = json.loads((ROOT / "results" / "scores.json").read_text())
    pq = np.load(ROOT / "results" / "per_query_scores.npz")
    out = {"sets": {}, "decision": {}}
    for s in SETS:
        r = scores[s]
        row = {"metric": r["metric"], "n_queries": r["n_queries"], "n_docs": r["n_docs"],
               "dense": round(100 * r["dense"]["main"], 1),
               "accuracy": {f"{a}__{m}": round(100 * r[f"{a}__{m}"]["main"], 1) for a in ["L0"] + ARMS for m in MODES},
               "vs_L0": {f"{a}__{m}": boot(pq[f"{s}__{a}__{m}"], pq[f"{s}__L0__{m}"]) for a in ARMS for m in MODES},
               "r100_alone": {a: round(100 * r[f"{a}__alone"]["r100"], 1) for a in ["L0"] + ARMS}}
        out["sets"][s] = row
    for a in ARMS:
        for m in ("rrf", "w07"):
            res = [out["sets"][s]["vs_L0"][f"{a}__{m}"] for s in SETS]
            up, down = sum(x["lo"] > 0 for x in res), sum(x["hi"] < 0 for x in res)
            out["decision"][f"{a}__{m}"] = {"sets_up": int(up), "sets_down": int(down), "passes": bool(up >= 2 and down == 0)}
    (ROOT / "results" / "summary.json").write_text(json.dumps(out, indent=1))
    for s in SETS:
        r = out["sets"][s]
        print(f"\n{s} ({r['metric']}, n={r['n_queries']}) dense alone {r['dense']}")
        for m in MODES:
            print(f"  {m:5s} L0 {r['accuracy'][f'L0__{m}']:5.1f} | " + "  ".join(
                f"{a} {r['accuracy'][f'{a}__{m}']:5.1f} ({r['vs_L0'][f'{a}__{m}']['diff']:+.1f} [{r['vs_L0'][f'{a}__{m}']['lo']:+.1f},{r['vs_L0'][f'{a}__{m}']['hi']:+.1f}])" for a in ARMS))
    print("\ndecision:", json.dumps(out["decision"]))


if __name__ == "__main__":
    main()
