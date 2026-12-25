"""Recall against exact search, and nDCG where there are labels, for every codec at several sizes.

    python3 bench.py quora-eg2 fiqa-bge fiqa-qwen ...      appends one JSON line per arm to results/bench.jsonl
"""
import glob
import json
import sys
import time
from pathlib import Path

import numpy as np
from baselines import (
    PcaScalar,
    faiss_scores,
    pca_opq_scores,
    pca_remex_scores,
    remex_scores,
)
from codec import PcaTrellis

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"


def load(name):
    """Documents, queries for recall, and (labelled query rows, their graded documents) or None."""
    if name == "quora-eg2":   # 1,000 test queries; the codec was designed while looking at the odd half of them
        X = np.concatenate([np.load(f) for f in sorted(glob.glob(str(DATA / "quora/shards/docs_*.npy")))])
        return X.astype(np.float32), np.load(DATA / "quora/q_dense.npy").astype(np.float32), None
    ds, model = name.split("-")
    X, Q = (np.load(DATA / f"{ds}_{model}_{p}.npy").astype(np.float32) for p in ("docs", "queries"))
    X, Q = (a / np.linalg.norm(a, axis=1, keepdims=True) for a in (X, Q))
    ids = json.load(open(DATA / f"{ds}_ids.json"))
    row, qrow = ({s: i for i, s in enumerate(ids[k])} for k in ("docs", "queries"))
    rel = {}
    for q, doc, g in json.load(open(DATA / f"{ds}_qrels.json")):
        if g > 0 and doc in row:
            rel.setdefault(qrow[q], {})[row[doc]] = g
    lab = sorted(rel)
    rest = np.setdiff1d(np.arange(len(Q)), lab)
    rest = np.sort(np.random.default_rng(0).permutation(rest)[:max(0, 2000 - len(lab))])
    return X, Q[np.r_[lab, rest].astype(int)], [rel[q] for q in lab]


def top(S, k):
    t = np.argpartition(-S, k, 1)[:, :k]
    return np.take_along_axis(t, np.argsort(-np.take_along_axis(S, t, 1), 1, kind="stable"), 1)


class Judge:
    def __init__(self, X, Q, rel):
        self.S, self.rel = Q @ X.T, rel
        self.T = top(self.S, 10)

    def __call__(self, S):
        t = top(S, 50)
        hit = np.array([len(set(a[:10]) & set(b)) / 10 for a, b in zip(t, self.T)])
        o = {"recall10": round(float(hit.mean()), 4), "se": round(float(hit.std() / len(hit) ** 0.5), 4),
             "true10_in_50": round(float(np.mean([len(set(a) & set(b)) / 10 for a, b in zip(t, self.T)])), 4)}
        if self.rel:
            disc = 1 / np.log2(np.arange(2, 12))
            nd = [sum(r.get(int(j), 0) * w for j, w in zip(t[i, :10], disc)) / sum(g * w for g, w in zip(sorted(r.values(), reverse=True), disc))
                  for i, r in enumerate(self.rel)]
            o["ndcg10"] = round(float(np.mean(nd)), 4)
        return o


def main():
    only = [a[7:] for a in sys.argv[1:] if a.startswith("--only=")]   # --only=remex runs that family alone
    for name in [a for a in sys.argv[1:] if not a.startswith("--")]:
        X, Q, rel = load(name)
        judge, n, d = Judge(X, Q, rel), len(X), X.shape[1]

        def put(codec, by, shared, S, t0):
            r = {"data": name, "n": n, "d": d, "queries": len(Q), "codec": codec, "bytes": round(by, 1), "shared": int(shared),
                 "total": round(by + shared / n, 1), **judge(S), "sec": round(time.time() - t0, 1)}
            print(json.dumps(r), flush=True)
            with open(HERE / "results/bench.jsonl", "a") as f:
                f.write(json.dumps(r) + "\n")

        def run(family):
            return not only or family in only

        if run("fp32"):
            put("fp32", 4 * d, 0, judge.S, time.time())
        for B in (32, 48, 64, 96, 128, 192, 256) if run("pca") else ():
            t0 = time.time()
            c = PcaTrellis(X, B)
            P = c.encode(X)
            put("pca+trellis", P.shape[1], c.shared_bytes, c.scores(Q, P), t0)
            t0 = time.time()
            c = PcaScalar(X, B)
            put("pca+rounding", c.bytes, c.shared_bytes, c.scores(X, Q), t0)
        for bits in (1, 2, 3, 4) if run("remex") else ():
            t0 = time.time()
            S, by, sh = remex_scores(X, Q, bits)
            put(f"remex {bits}-bit", by, sh, S, t0)
        for bits in (1, 2, 3, 4) if run("pca-remex") else ():
            for dims in (d // 4, d // 3, d // 2, 2 * d // 3, d):
                t0, dims = time.time(), dims // 8 * 8
                S, by, sh = pca_remex_scores(X, Q, bits, dims)
                put(f"pca-remex {bits}-bit x {dims}", by, sh, S, t0)
        for M in (48, 96, 128, 192) if run("pca-opq") else ():
            t0 = time.time()
            S, by, sh = pca_opq_scores(X, Q, 384, M)
            put(f"pca-opq {M}x8 on 384", by, sh, S, t0)
        for spec in () if not run("faiss") else ("RaBitQ1", "RaBitQ2", "RaBitQ4"):
            t0 = time.time()
            S, by, sh = faiss_scores(X, Q, spec)
            put(f"faiss {spec}", by, sh, S, t0)


if __name__ == "__main__":
    main()
