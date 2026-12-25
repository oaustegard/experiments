"""The trellis code on distances to 256 cluster centres, to compare with SAQ used the same way (saq_bench.py, "256 clusters").

    python3 cluster_bench.py quora-eg2 ...      appends one JSON line per size to results/cluster.jsonl

Every vector is still scanned. A vector stores the code, the two side numbers and one byte for its cluster.
"""
import json
import sys

import faiss
import numpy as np

from bench import HERE, Judge, load
from codec import PcaTrellis, Side

K = 256


def scores(X, Q, km, B):
    a = km.index.search(X, 1)[1].ravel()
    R = X - km.centroids[a]
    c = PcaTrellis(R, B)
    C = km.centroids + c.mu          # the codec subtracts its own mean, which is close to zero here
    Z, _ = c.decode(c.encode(R))
    m = np.einsum("ij,ij->i", X - C[a], C[a])
    m = Side(m).unpack(Side(m).pack(m)) - np.einsum("ij,ij->i", (C @ c.V)[a], Z)
    return (Q @ c.V) @ Z.T + (Q @ C.T)[:, a] + m, B + 3, c.shared_bytes + K * X.shape[1]


def main():
    for name in sys.argv[1:]:
        X, Q, rel = load(name)
        judge, (n, d) = Judge(X, Q, rel), X.shape
        km = faiss.Kmeans(d, K, niter=20, seed=1)
        km.train(X)
        for B in (32, 48, 64, 96, 128, 192, 256):
            S, by, shared = scores(X, Q, km, B)
            r = {"data": name, "n": n, "d": d, "codec": "pca+trellis, 256 clusters", "code": B, "bytes": by, "shared": shared,
                 "total": round(by + shared / n, 1), **judge(S)}
            print(json.dumps(r), flush=True)
            with open(HERE / "results/cluster.jsonl", "a") as f:
                f.write(json.dumps(r) + "\n")


if __name__ == "__main__":
    main()
