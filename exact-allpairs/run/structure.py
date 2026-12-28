"""What the exact graph buys beyond a ranked list: mutual-kNN components.

An edge joins i and j when each is in the other's top-k. The components of that graph
are a parameter-free clustering of the corpus. The question here is how much of it
survives when the neighbours come from compressed codes instead of fp32.
"""
import argparse, json
from pathlib import Path
import numpy as np


class DSU:
    def __init__(self, n):
        self.p = np.arange(n, dtype=np.int32)
    def find(self, x):
        p = self.p
        while p[x] != x:
            p[x] = p[p[x]]
            x = p[x]
        return x
    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[max(ra, rb)] = min(ra, rb)


def mutual_edges(idx, k):
    """Set of (min, max) pairs that are in each other's top-k."""
    n = idx.shape[0]
    nb = [set(r[:k].tolist()) for r in idx]
    out = set()
    for i in range(n):
        for j in nb[i]:
            if 0 <= j < n and i in nb[j]:
                out.add((i, j) if i < j else (j, i))
    return out


def components(n, edges):
    d = DSU(n)
    for i, j in edges:
        d.union(i, j)
    roots = np.array([d.find(i) for i in range(n)], dtype=np.int32)
    _, inv, cnt = np.unique(roots, return_inverse=True, return_counts=True)
    return inv, cnt


def summarize(n, edges, tag):
    inv, cnt = components(n, edges)
    nontriv = cnt[cnt > 1]
    return {
        "arm": tag,
        "edges": len(edges),
        "components": int(len(cnt)),
        "singletons": int((cnt == 1).sum()),
        "clusters_ge2": int(len(nontriv)),
        "largest_component": int(cnt.max()),
        "rows_in_clusters": int(nontriv.sum()),
    }, inv


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", required=True)
    ap.add_argument("--approx", nargs="*", default=[], help="name=path.npy pairs")
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--k-sweep", type=int, nargs="*", default=[])
    ap.add_argument("--out", required=True)
    ap.add_argument("--labels-out", default=None)
    a = ap.parse_args()

    ex = np.load(a.graph)["idx"]
    n = ex.shape[0]
    E = mutual_edges(ex, a.k)
    res, inv = summarize(n, E, "exact_f32")
    out = {"n": n, "k": a.k, "exact": res, "arms": {}}
    print(json.dumps(res))
    if a.labels_out:
        np.save(a.labels_out, inv)

    for spec in a.approx:
        name, path = spec.split("=", 1)
        gi = np.load(path)
        A = mutual_edges(gi, a.k)
        s, _ = summarize(n, A, name)
        inter = len(E & A)
        s["edge_recall"] = inter / len(E)
        s["edge_precision"] = inter / len(A) if A else 0.0
        # how an exact cluster fares: is every member still joined to it?
        out["arms"][name] = s
        print(json.dumps(s))

    if a.k_sweep:
        out["k_sweep"] = []
        loaded = [(nm, np.load(p)) for nm, p in (sp.split("=", 1) for sp in a.approx)]
        for kk in a.k_sweep:
            Ek = mutual_edges(ex, kk)
            row, _ = summarize(n, Ek, "exact_f32")
            row["k"] = kk
            row["arms"] = {}
            for nm, gi in loaded:
                Ak = mutual_edges(gi, kk)
                sk, _ = summarize(n, Ak, nm)
                inter = len(Ek & Ak)
                sk["edge_recall"] = inter / len(Ek) if Ek else None
                sk["giant_ratio"] = sk["largest_component"] / row["largest_component"]
                row["arms"][nm] = sk
            out["k_sweep"].append(row)
            print("k", kk, row["largest_component"], row["components"],
                  {nm: round(v["edge_recall"], 4) for nm, v in row["arms"].items()})
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
