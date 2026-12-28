"""Exact top-k self-retrieval graph over a normalized embedding matrix, in numpy.

Streams row tiles: never allocates the full N x N similarity matrix.
Writes neighbour ids + scores and the wall clock for the matmul+topk phase.
"""
import argparse, json, time
from pathlib import Path
import numpy as np


def exact_topk(X, k=10, tile=1024, progress=None):
    """Top-k per row by cosine (X rows unit norm), self excluded. Returns (idx, score)."""
    n = X.shape[0]
    idx = np.empty((n, k), dtype=np.int32)
    sco = np.empty((n, k), dtype=np.float32)
    for s in range(0, n, tile):
        e = min(s + tile, n)
        S = X[s:e] @ X.T                      # (tile, n) -- the only big buffer
        rows = np.arange(e - s)
        S[rows, np.arange(s, e)] = -2.0       # exclude self
        part = np.argpartition(-S, k, axis=1)[:, :k]
        pv = np.take_along_axis(S, part, axis=1)
        order = np.argsort(-pv, axis=1)
        idx[s:e] = np.take_along_axis(part, order, axis=1)
        sco[s:e] = np.take_along_axis(pv, order, axis=1)
        if progress:
            progress(e, n)
    return idx, sco


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vectors", required=True)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--tile", type=int, default=1024)
    ap.add_argument("--n", type=int, default=0, help="truncate the corpus to n rows")
    ap.add_argument("--out", default=None)
    ap.add_argument("--timing-json", default=None)
    args = ap.parse_args()

    X = np.load(args.vectors)
    if args.n:
        X = X[: args.n]
    X = np.ascontiguousarray(X, dtype=np.float32)
    n, d = X.shape
    nrm = np.linalg.norm(X, axis=1)
    assert abs(nrm.mean() - 1.0) < 1e-3, f"vectors are not unit norm (mean {nrm.mean()})"

    t0 = time.perf_counter()
    idx, sco = exact_topk(X, k=args.k, tile=args.tile)
    dt = time.perf_counter() - t0

    pairs = n * (n - 1) / 2
    macs = float(n) * n * d          # what the matmul actually does (full square)
    rec = {
        "n": n, "d": d, "k": args.k, "tile": args.tile,
        "distinct_pairs": pairs, "mult_adds_matmul": macs,
        "seconds": dt, "gmac_per_s": macs / dt / 1e9,
        "backend": "numpy/openblas f32, 4 vCPU",
    }
    print(json.dumps(rec, indent=1))
    if args.out:
        np.savez(args.out, idx=idx, score=sco)
    if args.timing_json:
        Path(args.timing_json).write_text(json.dumps(rec, indent=1) + "\n")


if __name__ == "__main__":
    main()
