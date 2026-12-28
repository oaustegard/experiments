"""One streaming pass over all distinct pairs: similarity histogram + the edges above a threshold.

Nothing but tiles of the similarity matrix is ever allocated: at n=55,314 the full f32
matrix would be 12.2 GB, the upper triangle 6.1 GB. The outputs are a 2,000-bin histogram
over all 1.53e9 pairs and the (i, j, cos) list above --tau.
"""
import argparse, json, time
from pathlib import Path
import numpy as np

BINS = 2000  # over [-1, 1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vectors", required=True)
    ap.add_argument("--tau", type=float, default=0.9)
    ap.add_argument("--tile", type=int, default=1024)
    ap.add_argument("--out", required=True)
    ap.add_argument("--edges-out", default=None)
    a = ap.parse_args()

    X = np.ascontiguousarray(np.load(a.vectors), dtype=np.float32)
    n, d = X.shape
    hist = np.zeros(BINS, dtype=np.int64)
    ei, ej, ev = [], [], []
    t0 = time.perf_counter()
    for s in range(0, n, a.tile):
        e = min(s + a.tile, n)
        S = X[s:e] @ X[s:].T                      # only columns >= s: each pair once
        # the strip's leading square holds each of its pairs twice: keep its upper triangle
        m = e - s
        S[:, :m][np.tril_indices(m)] = -2.0
        keep = S > -1.5
        v = S[keep]
        hist += np.bincount(np.clip(((v + 1.0) * (BINS / 2.0)).astype(np.int32), 0, BINS - 1),
                            minlength=BINS)
        hit = np.argwhere(S >= a.tau)
        if len(hit):
            ei.append(hit[:, 0] + s)
            ej.append(hit[:, 1] + s)
            ev.append(S[hit[:, 0], hit[:, 1]])
    dt = time.perf_counter() - t0

    total = int(hist.sum())
    expect = n * (n - 1) // 2
    assert total == expect, f"counted {total} pairs, expected {expect}"
    I = np.concatenate(ei) if ei else np.zeros(0, np.int64)
    J = np.concatenate(ej) if ej else np.zeros(0, np.int64)
    V = np.concatenate(ev) if ev else np.zeros(0, np.float32)
    centres = (np.arange(BINS) + 0.5) * (2.0 / BINS) - 1.0
    mean = float((hist * centres).sum() / total)
    cum = np.cumsum(hist)
    def q(p):
        return float(centres[int(np.searchsorted(cum, p * total))])
    rec = {
        "n": n, "d": d, "pairs": total, "seconds": dt,
        "tau": a.tau, "edges_above_tau": int(len(V)),
        "mean_cosine": mean, "median_cosine": q(0.5),
        "p99_cosine": q(0.99), "p999_cosine": q(0.999), "max_cosine": float(V.max()) if len(V) else None,
        "frac_pairs_above": {str(t): float((hist[int((t + 1) * BINS / 2):].sum()) / total)
                             for t in (0.5, 0.7, 0.8, 0.9, 0.95)},
        "hist_bins": BINS,
    }
    print(json.dumps(rec, indent=1))
    Path(a.out).write_text(json.dumps(rec, indent=1) + "\n")
    np.savez(Path(a.out).with_suffix(".npz"), hist=hist, centres=centres.astype(np.float32))
    if a.edges_out:
        np.savez(a.edges_out, i=I.astype(np.int32), j=J.astype(np.int32), v=V.astype(np.float32))


if __name__ == "__main__":
    main()
