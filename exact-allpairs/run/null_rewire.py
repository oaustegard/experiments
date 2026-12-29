"""Degree-preserving null for the mutual-kNN graph: double-edge swap, same measurement.

The comparison the hop distribution needs is not a random graph of the same mean
degree but a random graph of the same DEGREE SEQUENCE. This rewires the giant
component's edges in place (Maslov-Sneppen double-edge swap), which preserves
every node's degree exactly and destroys the geometry.
"""
import argparse, json, random, time
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components, dijkstra
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from hop_distance import mutual_adj


def swap(u, v, passes, rng):
    m = len(u)
    have = set(zip(u.tolist(), v.tolist())) | set(zip(v.tolist(), u.tolist()))
    done = 0
    for _ in range(passes * m):
        a, b = rng.randrange(m), rng.randrange(m)
        if a == b:
            continue
        u1, v1, u2, v2 = u[a], v[a], u[b], v[b]
        if rng.random() < 0.5:
            u2, v2 = v2, u2
        if u1 == v2 or u2 == v1:
            continue
        if (u1, v2) in have or (u2, v1) in have:
            continue
        for e in ((u1, v1), (v1, u1), (u2, v2), (v2, u2)):
            have.discard(e)
        u[a], v[a] = u1, v2
        u[b], v[b] = u2, v1
        for e in ((u1, v2), (v2, u1), (u2, v1), (v1, u2)):
            have.add(e)
        done += 1
    return done


def hop_stats(M, sources, chunk, rng_np, tag):
    ncomp, labels = connected_components(M, directed=False)
    sizes = np.bincount(labels)
    gc_nodes = np.flatnonzero(labels == int(np.argmax(sizes)))
    Msub = M[gc_nodes][:, gc_nodes]
    gn = len(gc_nodes)
    srcs = np.arange(gn) if not sources or sources >= gn else np.sort(rng_np.choice(gn, sources, replace=False))
    hist = np.zeros(256, np.int64)
    ecc = np.zeros(len(srcs), np.int32)
    t0 = time.perf_counter()
    for s in range(0, len(srcs), chunk):
        b = srcs[s:s + chunk]
        D = dijkstra(Msub, directed=False, unweighted=True, indices=b)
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
    return {
        "arm": tag, "giant_component": gn, "components": int(ncomp),
        "mean_degree_giant": float(np.asarray(Msub.sum(1)).ravel().mean()),
        "sources": int(len(srcs)), "exact": bool(len(srcs) == gn),
        "median_hops": qf(0.5), "mean_hops": float((d * hist).sum() / total),
        "p10_hops": qf(0.10), "p90_hops": qf(0.90), "p99_hops": qf(0.99),
        "max_hops": int(d[nz].max()), "diameter_giant": int(ecc.max()),
        "hop_fraction": {int(x): float(hist[x] / total) for x in nz},
        "seconds": time.perf_counter() - t0,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", required=True)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--passes", type=int, default=20)
    ap.add_argument("--sources", type=int, default=1500)
    ap.add_argument("--chunk", type=int, default=500)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    idx = np.load(a.graph)["idx"]
    n = idx.shape[0]
    M = mutual_adj(idx, a.k, n)
    labels = connected_components(M, directed=False)[1]
    sizes = np.bincount(labels)
    gc_nodes = np.flatnonzero(labels == int(np.argmax(sizes)))
    Msub = M[gc_nodes][:, gc_nodes].tocoo()
    keep = Msub.row < Msub.col
    u = Msub.row[keep].astype(np.int64).copy()
    v = Msub.col[keep].astype(np.int64).copy()
    gn = len(gc_nodes)
    deg0 = np.bincount(np.concatenate([u, v]), minlength=gn)

    rng = random.Random(a.seed)
    rng_np = np.random.default_rng(a.seed)
    real = hop_stats(M[gc_nodes][:, gc_nodes], a.sources, a.chunk, rng_np, "mutual_10nn")

    t0 = time.perf_counter()
    nswap = swap(u, v, a.passes, rng)
    swap_s = time.perf_counter() - t0
    R = csr_matrix((np.ones(len(u), np.int8), (u, v)), shape=(gn, gn))
    R = R + R.T
    deg1 = np.asarray(R.sum(1)).ravel()
    assert (deg0 == deg1).all(), "degree sequence not preserved"
    null = hop_stats(R, a.sources, a.chunk, np.random.default_rng(a.seed), "degree_preserving_null")

    rec = {
        "n": n, "k": a.k, "giant_component": gn, "edges_rewired": int(len(u)),
        "swaps_accepted": nswap, "swap_passes": a.passes, "swap_seconds": swap_s,
        "degree_sequence_preserved": True,
        "arms": {"mutual_10nn": real, "degree_preserving_null": null},
        "median_ratio_real_over_null": real["median_hops"] / null["median_hops"],
        "mean_ratio_real_over_null": real["mean_hops"] / null["mean_hops"],
    }
    print(json.dumps({k2: v for k2, v in rec.items() if k2 != "arms"}, indent=1))
    for nm, r in rec["arms"].items():
        print(nm, {k2: v for k2, v in r.items() if k2 != "hop_fraction"})
    Path(a.out).write_text(json.dumps(rec, indent=1) + "\n")


if __name__ == "__main__":
    main()
