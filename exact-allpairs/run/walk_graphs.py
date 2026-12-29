"""Three graphs from one top-k index, and the hop distance in each.

The mutual graph (`hop_distance.py`) keeps an edge only when i and j each pick the other.
That is one of three readings of the same top-k list, and the choice changes the path
length more than the geometry does, so all three are measured here:

  mutual    i and j each in the other's top-k   (undirected, the partition graph)
  directed  follow out-edges only               (every pick, one way)
  union     either picks the other              (undirected, what a two-way walk uses)
"""
import argparse, json, time
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra


def topk_csr(idx, k, n):
    src = np.repeat(np.arange(n, dtype=np.int64), k)
    dst = idx[:, :k].astype(np.int64).ravel()
    ok = (dst >= 0) & (dst < n)
    return csr_matrix((np.ones(int(ok.sum()), np.int8), (src[ok], dst[ok])), shape=(n, n))


def undirected_stats(M, nsrc, chunk, seed, tag, n_corpus):
    nc, lab = connected_components(M, directed=False)
    sizes = np.bincount(lab)
    gcn = np.flatnonzero(lab == int(np.argmax(sizes)))
    Ms = M[gcn][:, gcn]
    gn = len(gcn)
    srcs = np.arange(gn) if not nsrc or nsrc >= gn else np.sort(
        np.random.default_rng(seed).choice(gn, nsrc, replace=False))
    hist = np.zeros(256, np.int64)
    ecc = np.zeros(len(srcs), np.int32)
    t0 = time.perf_counter()
    for s in range(0, len(srcs), chunk):
        b = srcs[s:s + chunk]
        D = dijkstra(Ms, directed=False, unweighted=True, indices=b)
        Di = np.where(np.isinf(D), -1, D).astype(np.int32)
        ecc[s:s + len(b)] = Di.max(axis=1)
        hist += np.bincount(Di.ravel() + 1, minlength=256)[:256]
    hist = hist[1:]
    hist[0] -= len(srcs)
    total = int(hist.sum())
    d = np.arange(len(hist))
    cum = np.cumsum(hist)
    nz = np.flatnonzero(hist)

    def qf(q):
        return int(d[np.searchsorted(cum, q * total, side="left")])
    p_same = float((sizes.astype(np.float64) ** 2).sum() - n_corpus) / (n_corpus * (n_corpus - 1))
    return {
        "arm": tag, "directed": False, "edges": int(M.nnz // 2), "components": int(nc),
        "giant_component": gn, "giant_fraction": gn / n_corpus,
        "singletons": int((sizes == 1).sum()),
        "mean_degree_giant": float(np.asarray(Ms.sum(1)).ravel().mean()),
        "sources": int(len(srcs)), "exact": bool(len(srcs) == gn),
        "median_hops": qf(0.5), "mean_hops": float((d * hist).sum() / total),
        "p10_hops": qf(0.10), "p90_hops": qf(0.90), "p99_hops": qf(0.99),
        "max_hops": int(d[nz].max()),
        "diameter_giant": int(ecc.max()), "radius_giant": int(ecc.min()),
        "p_random_corpus_pair_unreachable": 1.0 - p_same,
        "hop_fraction": {int(x): float(hist[x] / total) for x in nz},
        "seconds": time.perf_counter() - t0,
    }


def directed_stats(A, nsrc, chunk, seed, n):
    ns, _ = connected_components(A, directed=True, connection="strong")
    sl = np.bincount(connected_components(A, directed=True, connection="strong")[1])
    nw, labw = connected_components(A, directed=True, connection="weak")
    srcs = np.sort(np.random.default_rng(seed).choice(n, min(nsrc, n), replace=False))
    hist = np.zeros(256, np.int64)
    unreach = 0
    t0 = time.perf_counter()
    for s in range(0, len(srcs), chunk):
        b = srcs[s:s + chunk]
        D = dijkstra(A, directed=True, unweighted=True, indices=b)
        inf = np.isinf(D)
        unreach += int(inf.sum())
        hist += np.bincount(np.where(inf, -1, D).astype(np.int32).ravel() + 1, minlength=256)[:256]
    hist = hist[1:]
    hist[0] -= len(srcs)
    total = int(hist.sum())
    d = np.arange(len(hist))
    cum = np.cumsum(hist)
    nz = np.flatnonzero(hist)

    def qf(q):
        return int(d[np.searchsorted(cum, q * total, side="left")])
    return {
        "arm": "directed", "directed": True, "edges": int(A.nnz),
        "strong_components": int(ns), "largest_strong_component": int(sl.max()),
        "weak_components": int(nw), "largest_weak_component": int(np.bincount(labw).max()),
        "sources": int(len(srcs)), "exact": False,
        "reachable_ordered_pairs": total, "unreachable_ordered_pairs": unreach,
        "p_random_corpus_pair_unreachable": unreach / (len(srcs) * (n - 1)),
        "median_hops": qf(0.5), "mean_hops": float((d * hist).sum() / total),
        "p10_hops": qf(0.10), "p90_hops": qf(0.90), "p99_hops": qf(0.99),
        "max_hops": int(d[nz].max()),
        "hop_fraction": {int(x): float(hist[x] / total) for x in nz},
        "seconds": time.perf_counter() - t0,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", required=True)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--sources", type=int, default=1500)
    ap.add_argument("--chunk", type=int, default=200)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    idx = np.load(a.graph)["idx"]
    n = idx.shape[0]
    A = topk_csr(idx, a.k, n)
    M = csr_matrix(A.multiply(A.T), dtype=np.int8)
    U = csr_matrix(A.maximum(A.T), dtype=np.int8)
    for G in (M, U):
        G.setdiag(0)
        G.eliminate_zeros()

    out = {"n": n, "k": a.k, "arms": {}}
    for tag, G in (("mutual", M), ("union", U)):
        r = undirected_stats(G, a.sources, a.chunk, a.seed, tag, n)
        out["arms"][tag] = r
        print(json.dumps({x: y for x, y in r.items() if x != "hop_fraction"}))
    r = directed_stats(A, a.sources, a.chunk, a.seed, n)
    out["arms"]["directed"] = r
    print(json.dumps({x: y for x, y in r.items() if x != "hop_fraction"}))
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
