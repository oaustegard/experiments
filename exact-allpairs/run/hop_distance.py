"""Hop-distance distribution in the exact mutual-kNN graph.

Builds the mutual-k graph from the exact top-k index, finds components, and
computes the EXACT all-pairs hop distribution inside the giant component by
running one BFS per node in chunks (keeping only the aggregated histogram and
each node's eccentricity, never the distance matrix).
"""
import argparse, json, time
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra


def mutual_adj(idx, k, n):
    """CSR adjacency of the mutual-kNN graph: i~j iff each is in the other's top-k."""
    src = np.repeat(np.arange(n, dtype=np.int64), k)
    dst = idx[:, :k].astype(np.int64).ravel()
    ok = (dst >= 0) & (dst < n)
    src, dst = src[ok], dst[ok]
    # directed edge set as a sparse 0/1 matrix; mutual = A & A.T
    A = csr_matrix((np.ones(len(src), np.int8), (src, dst)), shape=(n, n))
    A.data[:] = 1
    M = A.multiply(A.T)            # both directions present
    M = csr_matrix(M, dtype=np.int8)
    M.setdiag(0)
    M.eliminate_zeros()
    return M


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", required=True)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--chunk", type=int, default=400)
    ap.add_argument("--sources", type=int, default=0, help="0 = every node (exact)")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", required=True)
    ap.add_argument("--ecc-out", default=None)
    a = ap.parse_args()

    idx = np.load(a.graph)["idx"]
    n = idx.shape[0]
    M = mutual_adj(idx, a.k, n)
    n_edges = int(M.nnz // 2)

    ncomp, labels = connected_components(M, directed=False)
    sizes = np.bincount(labels)
    gc = int(np.argmax(sizes))
    gc_nodes = np.flatnonzero(labels == gc)
    gc_n = len(gc_nodes)

    deg = np.asarray(M.sum(axis=1)).ravel()
    gc_deg = deg[gc_nodes]

    # P(two uniformly random corpus rows are connected at all)
    p_same = float((sizes.astype(np.float64) ** 2).sum() - n) / (n * (n - 1))

    # exact all-pairs hop histogram inside the giant component
    Msub = M[gc_nodes][:, gc_nodes]
    srcs = np.arange(gc_n)
    rng = np.random.default_rng(a.seed)
    if a.sources and a.sources < gc_n:
        srcs = np.sort(rng.choice(gc_n, a.sources, replace=False))
    hist = np.zeros(256, dtype=np.int64)
    ecc = np.zeros(len(srcs), dtype=np.int32)
    t0 = time.perf_counter()
    for s in range(0, len(srcs), a.chunk):
        batch = srcs[s:s + a.chunk]
        D = dijkstra(Msub, directed=False, unweighted=True, indices=batch)
        Di = np.where(np.isinf(D), -1, D).astype(np.int32)
        ecc[s:s + len(batch)] = Di.max(axis=1)
        hist += np.bincount(Di.ravel() + 1, minlength=256)[:256]
        if s % (a.chunk * 10) == 0:
            print(f"  {s}/{len(srcs)}  {time.perf_counter()-t0:.1f}s", flush=True)
    dt = time.perf_counter() - t0

    hist = hist[1:]                      # drop the -1 (unreachable) slot: none inside a component
    hist[0] -= len(srcs)                 # remove the d=0 self entries
    total = int(hist.sum())
    dists = np.arange(len(hist))
    nz = np.flatnonzero(hist)
    cum = np.cumsum(hist)

    def q(p):
        return int(dists[np.searchsorted(cum, p * total, side="left")])

    mean = float((dists * hist).sum() / total)
    rec = {
        "n": n, "k": a.k,
        "mutual_edges": n_edges,
        "giant_edges": int(Msub.nnz // 2),
        "edges_outside_giant": int(n_edges - Msub.nnz // 2),
        "components": int(ncomp),
        "giant_component": gc_n,
        "giant_fraction": gc_n / n,
        "mean_degree_all": float(deg.mean()),
        "mean_degree_giant": float(gc_deg.mean()),
        "median_degree_giant": int(np.median(gc_deg)),
        "max_degree_giant": int(gc_deg.max()),
        "exact": bool(not a.sources or a.sources >= gc_n),
        "sources": int(len(srcs)),
        "ordered_pairs_counted": total,
        "hop_histogram": {int(d): int(hist[d]) for d in nz},
        "hop_fraction": {int(d): float(hist[d] / total) for d in nz},
        "median_hops": q(0.5),
        "p10_hops": q(0.10), "p25_hops": q(0.25), "p75_hops": q(0.75),
        "p90_hops": q(0.90), "p99_hops": q(0.99),
        "mean_hops": mean,
        "max_hops": int(dists[nz].max()),
        "diameter_giant": int(ecc.max()),
        "radius_giant": int(ecc.min()),
        "mean_eccentricity": float(ecc.mean()),
        "p_random_corpus_pair_connected": p_same,
        "p_random_corpus_pair_unreachable": 1.0 - p_same,
        "both_in_giant": (gc_n / n) ** 2,
        "bfs_seconds": dt,
        "component_size_top10": [int(x) for x in np.sort(sizes)[::-1][:10]],
        "singletons": int((sizes == 1).sum()),
    }
    print(json.dumps({k2: v for k2, v in rec.items() if k2 not in ("hop_histogram", "hop_fraction")}, indent=1))
    print("hop histogram:", rec["hop_histogram"])
    Path(a.out).write_text(json.dumps(rec, indent=1) + "\n")
    if a.ecc_out:
        np.save(a.ecc_out, ecc)


if __name__ == "__main__":
    main()
