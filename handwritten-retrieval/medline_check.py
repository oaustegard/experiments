"""Do PubMed term vectors help the SciFact ranker once seed noise is accounted for?

Reads the 10-seed runs of `ltr.py scifact --arm lexical --seeds 10 [--medline ...]` and
writes per-arm seed statistics, a paired bootstrap of each seed-averaged ensemble against
the ensemble without MEDLINE features, and the scores split by whether a test claim has a
training claim at cosine 0.5 or more.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import HERE, paired_bootstrap, save_json  # noqa: E402
from sibling_check import neighbours  # noqa: E402

ARMS = {"none": "", "mesh": "_mesh", "lsa": "_lsa", "mesh_lsa": "_mesh_lsa"}


def main():
    runs = {a: json.load(open(HERE / "results" / f"scifact_lexical{s}_s10.json")) for a, s in ARMS.items()}
    out = {}
    for a, r in runs.items():
        test = np.array([s["test"] for s in r["seed_runs"]])
        stop = np.array([s["stop_ndcg"] for s in r["seed_runs"]])
        row = {"ensemble": r["test_ltr"], "seed_mean": float(test.mean()), "seed_sd": float(test.std(ddof=1)),
               "seed_min": float(test.min()), "seed_max": float(test.max()),
               "stop_seed_mean": float(stop.mean()), "seed0": float(test[0])}
        if a != "none":
            row["delta_vs_none"] = paired_bootstrap(r["per_query"], runs["none"]["per_query"])
        out[a] = row
        print(a, {k: (round(v, 2) if isinstance(v, float) else [round(x, 2) for x in v]) for k, v in row.items()})
    # where the gains sit: test claims with / without a training claim at word TF-IDF cosine >= 0.5
    te, mx, _ = neighbours("scifact")
    base = runs["none"]
    split = {}
    for tag, m in (("twin", mx >= 0.5), ("no_twin", mx < 0.5), ("below_0.3", mx < 0.3)):
        qs = [q for q, k in zip(te, m) if k]
        row = {"n": len(qs), "bm25": float(np.mean([base["per_query_bm25"][q] for q in qs])),
               "fusion": float(np.mean([base["per_query_fusion"][q] for q in qs]))}
        for a, r in runs.items():
            row[a] = float(np.mean([r["per_query"][q] for q in qs]))
        split[tag] = row
        print(tag, {k: round(v, 2) for k, v in row.items()})
    out["twin_split"] = split
    save_json(out, HERE / "results" / "scifact_medline.json")


if __name__ == "__main__":
    main()
