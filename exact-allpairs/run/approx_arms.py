"""Recall of approximate self-retrieval against the exact graph.

Arms: remex at 1/2/4 bits (the page's shipped configuration is bits=2, seed=42,
corpus mean) and int8 scalar quantization. Every corpus row is a query; the query
side stays fp32, as in the pages (the query is embedded live, the corpus is stored
compressed).
"""
import argparse, json, time
from pathlib import Path
import numpy as np
import remex


def recall_at(exact_idx, got_idx, k):
    """Mean |exact top-k ∩ approx top-k| / k over rows."""
    hits = 0
    for e, g in zip(exact_idx[:, :k], got_idx[:, :k]):
        hits += len(set(e.tolist()) & set(g.tolist()))
    return hits / (len(exact_idx) * k)


def top1_hit(exact_idx, got_idx):
    return float((exact_idx[:, 0] == got_idx[:, 0]).mean())


def int8_arm(X, Q, k, rows):
    """Per-vector symmetric int8, scored fp32 x dequantized int8."""
    s = np.abs(X).max(axis=1, keepdims=True) / 127.0
    C = np.rint(X / s).astype(np.int8)
    idx = np.empty((len(rows), k), dtype=np.int32)
    Cf = C.astype(np.float32) * s          # dequantized corpus
    for b in range(0, len(rows), 2048):
        sel = rows[b:b + 2048]
        S = Q[b:b + 2048] @ Cf.T
        S[np.arange(len(sel)), sel] = -2.0
        part = np.argpartition(-S, k, axis=1)[:, :k]
        pv = np.take_along_axis(S, part, axis=1)
        idx[b:b + 2048] = np.take_along_axis(part, np.argsort(-pv, axis=1), axis=1)
    return idx, {"bytes_per_vector": X.shape[1] + 4}


def f16_arm(X, Q, k, rows):
    """The corpus stored as float16 and read back; the query side stays fp32."""
    Cf = X.astype(np.float16).astype(np.float32)
    idx = np.empty((len(rows), k), dtype=np.int32)
    for b in range(0, len(rows), 2048):
        sel = rows[b:b + 2048]
        S = Q[b:b + 2048] @ Cf.T
        S[np.arange(len(sel)), sel] = -2.0
        part = np.argpartition(-S, k, axis=1)[:, :k]
        pv = np.take_along_axis(S, part, axis=1)
        idx[b:b + 2048] = np.take_along_axis(part, np.argsort(-pv, axis=1), axis=1)
    return idx, {"bytes_per_vector": X.shape[1] * 2}


def remex_arm(X, Q, k, rows, bits):
    q = remex.Quantizer(X.shape[1], bits=bits, seed=42, mean=remex.corpus_mean(X))
    t0 = time.perf_counter()
    comp = q.encode(X)
    enc_s = time.perf_counter() - t0
    idx = np.empty((len(rows), k), dtype=np.int32)
    for b in range(0, len(rows), 1024):
        sel = rows[b:b + 1024]
        gi, gs = q.search_batch(comp, Q[b:b + 1024], k=k + 1)
        out = np.empty((len(sel), k), dtype=np.int32)
        for r, (row, me) in enumerate(zip(gi, sel)):
            keep = [j for j in row.tolist() if j != me][:k]
            while len(keep) < k:
                keep.append(-1)
            out[r] = keep
        idx[b:b + 1024] = out
    return idx, {"encode_seconds": enc_s, "bytes_per_vector": comp.nbytes / comp.n}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vectors", required=True)
    ap.add_argument("--graph", required=True)
    ap.add_argument("--queries", type=int, default=4096, help="row subsample used as queries")
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--arms", default="remex1,remex2,remex4,int8")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    X = np.ascontiguousarray(np.load(a.vectors), dtype=np.float32)
    g = np.load(a.graph)
    n = X.shape[0]
    rng = np.random.default_rng(1)
    rows = np.sort(rng.choice(n, size=min(a.queries, n), replace=False)) if a.queries < n else np.arange(n)
    Q = np.ascontiguousarray(X[rows])
    exact = g["idx"][rows]

    out = {"n": n, "d": int(X.shape[1]), "queries": int(len(rows)), "k": a.k,
           "remex_version": remex.__version__, "arms": {}}
    for arm in a.arms.split(","):
        t0 = time.perf_counter()
        if arm.startswith("remex"):
            idx, extra = remex_arm(X, Q, a.k, rows, int(arm[5:]))
        elif arm == "f16":
            idx, extra = f16_arm(X, Q, a.k, rows)
        elif arm == "int8":
            idx, extra = int8_arm(X, Q, a.k, rows)
        else:
            raise SystemExit(f"unknown arm {arm}")
        rec = {
            "recall@1": recall_at(exact, idx, 1),
            "recall@10": recall_at(exact, idx, a.k),
            "top1_exact": top1_hit(exact, idx),
            "search_seconds": time.perf_counter() - t0,
            **extra,
        }
        out["arms"][arm] = rec
        print(arm, json.dumps(rec))
        np.save(Path(a.out).parent / f"approx_{arm}_idx.npy", idx)
    Path(a.out).write_text(json.dumps(out, indent=1) + "\n")


if __name__ == "__main__":
    main()
