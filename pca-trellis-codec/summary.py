"""Reduce results/bench.jsonl to results/summary.json: recall near 100 bytes, and the bytes each codec needs for a given recall.

Bytes are totals, with the shared tables divided over the corpus. Between two measured sizes the recall is interpolated on a
logarithmic byte axis. `best_other` is the best curve among all codecs but the trellis.
"""
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent / "results"
rows = [json.loads(line) for line in open(HERE / "bench.jsonl")]
FAMILY = {"trellis": lambda c: c == "pca+trellis", "rounding": lambda c: c == "pca+rounding",
          "remex": lambda c: c.startswith("remex"), "pca_remex": lambda c: c.startswith("pca-remex"),
          "pca_opq": lambda c: c.startswith("pca-opq"), "rabitq": lambda c: c.startswith("faiss")}
OTHERS = [f for f in FAMILY if f != "trellis"]


def frontier(points):
    """Points that no smaller point matches."""
    out = []
    for b, r in sorted(points):
        if not out or r > out[-1][1]:
            out.append((b, r))
    return out


def at(points, size):
    b, r = np.array(points).T
    return round(float(np.interp(np.log(size), np.log(b), r)), 3) if b[0] <= size <= b[-1] else None


def needs(points, recall):
    b, r = np.array(points).T
    return round(float(np.exp(np.interp(recall, r, np.log(b)))), 1) if r[0] <= recall <= r[-1] else None


out = {}
for name in dict.fromkeys(r["data"] for r in rows):
    P = {f: frontier([(r["total"], r["recall10"]) for r in rows if r["data"] == name and ok(r["codec"])]) for f, ok in FAMILY.items()}
    o = {"n": next(r["n"] for r in rows if r["data"] == name), "d": next(r["d"] for r in rows if r["data"] == name)}
    for size in (105, 140, 200):
        a = {f: at(p, size) for f, p in P.items()}
        o[f"at_{size}"] = a | {"best_other": max(a[f] for f in OTHERS if a[f])}
    for recall in (0.8, 0.85, 0.9, 0.95):
        b = {f: needs(p, recall) for f, p in P.items()}
        b["best_other"] = min((b[f] for f in OTHERS if b[f]), default=None)
        for f in ("rounding", "remex", "best_other"):
            b[f"saved_vs_{f}_pct"] = round(100 * (1 - b["trellis"] / b[f]), 0) if b["trellis"] and b[f] else None
        o[f"bytes_for_{100 * recall:.0f}"] = b
    out[name] = o
json.dump(out, open(HERE / "summary.json", "w"), indent=1)
for name, o in out.items():
    print(name, o["n"])
    for k, v in o.items():
        if isinstance(v, dict):
            print("  ", k, v)
