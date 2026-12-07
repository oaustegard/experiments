"""Tier B (LambdaMART on label-free views) and tier C (adds features built from training-split
relevance labels, leave-one-out for the training queries themselves)."""
import sys, json, numpy as np, lightgbm as lgb, scipy.sparse as sp
from common import *
from fuse import Data, fast_ndcg, combine

def query_sims(D):
    """Cosine between every pair of query texts, word and char views (no labels)."""
    qt = [D.queries[q] for q in D.qids]
    V = Vocab(); C = V.fit_counts([words(t) for t in qt]); X, _ = tfidf_l2(C)
    V3 = Vocab(); C3 = V3.fit_counts([chargrams(t) for t in qt]); X3, _ = tfidf_l2(C3)
    return dense(X @ X.T), dense(X3 @ X3.T)

def label_views(D, splits=("train",), sims=None, hide=None):
    """Label features. R[t, d] = graded relevance of doc d to labelled query t.
    A query never sees its own labels (diagonal of the query-query similarity is zeroed).
    hide: optional array of query rows whose labels are withheld (for cross-validated views)."""
    nq, nd = len(D.qids), len(D.dids)
    rows, cols, vals = [], [], []
    for s in splits:
        for q, rel in D.qrels[s].items():
            if q not in D.qpos: continue
            for d, g in rel.items():
                if d in D.dpos and g > 0:
                    rows.append(D.qpos[q]); cols.append(D.dpos[d]); vals.append(g)
    R = sp.csr_matrix((vals, (rows, cols)), shape=(nq, nd), dtype=np.float32)
    Sw, Sc = sims
    out = {}
    for tag, S in (("w", Sw), ("c", Sc)):
        S = S.copy(); np.fill_diagonal(S, 0)
        if hide is not None: S[:, hide] = 0
        for p in (1, 3):
            out[f"lab_sum_{tag}{p}"] = np.asarray((sp.csr_matrix(S ** p) @ R).todense()) if False else (S ** p) @ R.toarray()
        # max similarity to a labelled query that marks this doc relevant
        mx = np.zeros((nq, nd), np.float32)
        Rb = (R > 0).tocsc()
        top = np.argsort(-S, axis=1)[:, :30]
        for i in range(nq):
            for t in top[i][::-1]:
                s = S[i, t]
                if s <= 0: continue
                js = R.indices[R.indptr[t]:R.indptr[t+1]]
                mx[i, js] = np.maximum(mx[i, js], s)
        out[f"lab_max_{tag}"] = mx
    pri = np.asarray(R.sum(0)).ravel()
    own = R.toarray()
    out["lab_prior"] = np.log1p(np.maximum(pri[None, :] - own, 0))
    return {k: np.asarray(v, np.float32) for k, v in out.items()}

def candidates(F, k):
    idx = np.argpartition(-F, k, axis=1)[:, :k]
    return idx

def make_table(D, rows, cand, feats, G=None):
    """rows: query row indices; cand: len(rows) x k doc indices."""
    n, k = cand.shape
    X = np.zeros((n * k, len(feats)), np.float32)
    for j, (name, M) in enumerate(feats):
        X[:, j] = (M[rows][np.arange(n)[:, None], cand]).ravel() if M.ndim == 2 else np.repeat(M[rows], k)
    y = G[np.arange(n)[:, None], cand].ravel().astype(int) if G is not None else None
    return X, y, np.full(n, k)

def feature_list(D, w, extra=None):
    feats = []
    F = combine(D.Z, w, slice(None))
    feats.append(("fused", F))
    for k in D.raw:
        feats.append((k, D.raw[k])); feats.append(("z_" + k, D.Z[k]))
    # per-query scalars
    qlen = np.array([len(words(D.queries[q])) for q in D.qids], np.float32)
    feats.append(("qlen", qlen))
    feats.append(("q_bm25_max", D.raw["bm25"].max(1)))
    feats.append(("q_bm25_gap", np.sort(D.raw["bm25"], axis=1)[:, -1] - np.sort(D.raw["bm25"], axis=1)[:, -10]))
    if extra:
        for k, v in extra.items():
            feats.append((k, v)); feats.append(("z_" + k, zrow(v)))
    return F, feats

PARAMS = dict(objective="lambdarank", metric="ndcg", eval_at=[10], learning_rate=0.05, num_leaves=15,
              min_data_in_leaf=30, feature_fraction=0.7, bagging_fraction=0.8, bagging_freq=1,
              lambda_l2=5.0, verbose=-1, seed=0, label_gain=[0, 1, 3], lambdarank_truncation_level=20, num_threads=3)

def fit(X, y, grp, rounds, Xv=None, yv=None, gv=None, params=None):
    p = dict(PARAMS); p.update(params or {})
    ds = lgb.Dataset(X, y, group=grp)
    if Xv is not None:
        dv = lgb.Dataset(Xv, yv, group=gv)
        return lgb.train(p, ds, rounds, valid_sets=[dv], callbacks=[lgb.early_stopping(100, verbose=False)])
    return lgb.train(p, ds, rounds)

def rerank_scores(model, X, n, k, it=None):
    return model.predict(X, num_iteration=it).reshape(n, k)

def eval_rerank(sc, cand, G):
    S = np.full(G.shape, -1e9, np.float32)
    S[np.arange(len(cand))[:, None], cand] = sc
    return S
