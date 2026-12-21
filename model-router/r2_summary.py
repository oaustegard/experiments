#!/usr/bin/env python3
"""Round 2 digest of results/test.json: Ettin arms grouped by recipe (seed means), merges, and the Jev baselines."""
import json
import numpy as np
from common import HERE

A = json.load(open(HERE / "results" / "test.json"))["arms"]
KEYS = {"tier": ["exact", "under", "auc_ge_opus", "nll", "ece"], "effort": ["exact", "under", "auc_ge_high", "nll"]}
pick = lambda a: {f: {k: round(float(A[a][f][k]), 3) for k in ks if k in A[a][f]} for f, ks in KEYS.items()}
out = {"baselines": {n: pick(n) for n in ("prior (most common label)", "jev, top pick (incumbent read)", "jev + calibrator",
                                          "jev + calibrator, fit on val only")}, "seed_means": {}, "merges": {}, "with_jev": {}}
for rec in ("17m_ce_all", "17m_ord_all"):
    arms = [a for a in A if a.startswith(f"ettin spike ({rec}_s")]
    out["seed_means"][rec] = {f: {k: round(float(np.mean([A[a][f][k] for a in arms])), 3) for k in ks} for f, ks in KEYS.items()}
    out["seed_means"][rec]["n_seeds"] = len(arms)
for m in ("ens-17m-ce4", "soup-17m-ce4", "ens-17m-ord4", "soup-17m-ord4", "ens-17m-ordarms", "soup-17m-ordarms",
          "17m_ord_attn_s0", "17m_ord_mlp_s0"):
    out["merges"][m] = pick(f"ettin spike ({m})")
    out["with_jev"][m] = pick(f"ettin + jev, calibrated on val ({m})")
for rec in ("17m_ce_all", "17m_ord_all"):
    arms = [a for a in A if a.startswith(f"ettin + jev, calibrated on val ({rec}_s")]
    out["with_jev"][rec + " seed mean"] = {"tier": {"exact": round(float(np.mean([A[a]["tier"]["exact"] for a in arms])), 3)}}
json.dump(out, open(HERE / "results" / "r2_summary.json", "w"), indent=1)
print(json.dumps(out["seed_means"], indent=1)); print(json.dumps({k: v["tier"] for k, v in out["merges"].items()}, indent=0))
