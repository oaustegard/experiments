"""Can a compressed index find near-duplicates? Decision: is this pair's cosine >= tau.

Ground truth is the exhaustive pass in exact_edges.py. The approximate side asks remex
for a wide top-k per row and keeps every pair it scores at or above tau; the run asserts
that the k-th estimated score is below tau for every row, so no qualifying pair can
sit outside the window.
"""
import argparse, json, time
from pathlib import Path
import numpy as np
import remex


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vectors", required=True)
    ap.add_argument("--edges", required=True)
    ap.add_argument("--tau", type=float, default=0.9)
    ap.add_argument("--bits", type=int, nargs="+", default=[2, 4])
    ap.add_argument("--window", type=int, default=50)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    X = np.ascontiguousarray(np.load(a.vectors), dtype=np.float32)
    n = X.shape[0]
    e = np.load(a.edges)
    truth = {(int(i), int(j)) for i, j in zip(e["i"], e["j"])}

    out = {"n": n, "tau": a.tau, "window": a.window, "true_edges": len(truth),
           "remex_version": remex.__version__, "arms": {}}
    for bits in a.bits:
        q = remex.Quantizer(X.shape[1], bits=bits, seed=42, mean=remex.corpus_mean(X))
        comp = q.encode(X)
        found, tail_max = set(), -1.0
        t0 = time.perf_counter()
        for b in range(0, n, 1024):
            gi, gs = q.search_batch(comp, X[b:b + 1024], k=a.window)
            tail_max = max(tail_max, float(gs[:, -1].max()))
            hit = np.argwhere(gs >= a.tau)
            for r, c in hit:
                i, j = b + int(r), int(gi[r, c])
                if i == j:
                    continue
                found.add((i, j) if i < j else (j, i))
        dt = time.perf_counter() - t0
        tp = len(found & truth)
        out["arms"][f"remex{bits}"] = {
            "window_tail_max_score": tail_max,
            "window_is_sufficient": tail_max < a.tau,
            "reported_edges": len(found),
            "true_positives": tp,
            "false_positives": len(found) - tp,
            "recall": tp / len(truth) if truth else None,
            "precision": tp / len(found) if found else None,
            "seconds": dt,
        }
        print(bits, json.dumps(out["arms"][f"remex{bits}"]))
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
