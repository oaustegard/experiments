"""Do PubMed term vectors help the SciFact ranker once seed noise is accounted for?

Reads the 10-seed runs of `ltr.py scifact --arm lexical --seeds 10 [--medline ...]` and
writes per-arm seed statistics plus a paired bootstrap of each seed-averaged ensemble against
the ensemble without MEDLINE features.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import HERE, paired_bootstrap, save_json  # noqa: E402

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
    save_json(out, HERE / "results" / "scifact_medline.json")


if __name__ == "__main__":
    main()
