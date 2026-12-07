"""SciFact train CV with folds grouped so that no relevant document is shared across folds:
a ranker cannot score by recognising a document it saw labelled relevant."""
import sys, json, numpy as np
from common import *
from fuse import Data, fast_ndcg, combine, ascend
from ltr import *

def grouped_folds(D, split="train", k=5, seed=0):
    r, G = D.gains(split)
    parent = list(range(len(r)))
    def find(x):
        while parent[x] != x: parent[x] = parent[parent[x]]; x = parent[x]
        return x
    owner = {}
    for i in range(len(r)):
        for d in np.where(G[i] > 0)[0]:
            if d in owner: parent[find(i)] = find(owner[d])
            else: owner[d] = i
    comp = np.array([find(i) for i in range(len(r))])
    rng = np.random.RandomState(seed); cs = rng.permutation(np.unique(comp))
    folds = [[] for _ in range(k)]
    for c in cs:
        min(folds, key=len).extend(np.where(comp == c)[0])
    return r, G, [np.array(f) for f in folds]

def run(D, folds, r, G, K=100, rounds=300, params=None, zonly=False, extra_views=None, names=None):
    names = names or list(D.raw)
    perm = np.concatenate(folds); A, B = [], []
    for f in folds:
        tr = np.setdiff1d(perm, f)
        w, _ = ascend(D, r[tr], G[tr], names, init={"bm25": 1.0}, rounds=2)
        F, feats = feature_list(D, w, extra_views)
        if zonly: feats = [(n, M) for n, M in feats if n.startswith("z_") or n in ("fused", "qlen")]
        F = D.mask(F, np.arange(len(D.qids))); cand = candidates(F, K)
        Xtr, ytr, gtr = make_table(D, r[tr], cand[r[tr]], feats, G[tr])
        Xte, yte, gte = make_table(D, r[f], cand[r[f]], feats, G[f])
        m = fit(Xtr, ytr, gtr, rounds, params=params)
        A.append(fast_ndcg(F[r[f]], G[f])); B.append(fast_ndcg(eval_rerank(rerank_scores(m, Xte, len(f), K), cand[r[f]], G[f]), G[f]))
    wts = [len(f) for f in folds]
    return round(float(np.average(A, weights=wts)), 2), round(float(np.average(B, weights=wts)), 2)

if __name__ == "__main__":
    D = Data("scifact")
    r, G, folds = grouped_folds(D)
    rng = np.random.RandomState(0); rfolds = np.array_split(rng.permutation(len(r)), 5)
    out = {"fold_sizes_grouped": [len(f) for f in folds]}
    for tag, ff in (("random_folds", rfolds), ("doc_disjoint_folds", folds)):
        a, b = run(D, ff, r, G, rounds=300, params=dict(num_leaves=15))
        out[tag] = {"fusion": a, "lambdamart": b, "lambdamart_minus_fusion": round(b - a, 2)}
        print(tag, out[tag], flush=True)
    save_json("scifact_cv.json", out)
