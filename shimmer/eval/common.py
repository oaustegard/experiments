"""Shared helpers for the shimmer evals: metrics, tie-breaking, fusion, paired bootstrap, BM25, shimmer.

Metric conventions copy sparseup-v2/remex/compress.py so numbers sit next to SparseUp v2's:
nDCG@10 with linear gain and the ideal DCG taken over every judged doc, R@100 with the
denominator of every judged positive, BEIR's ignore_identical_ids, score ties broken as
trec_eval does (document id descending).
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import numpy as np

EVAL = Path(__file__).resolve().parent
RESULTS = EVAL / "results"
DATA = EVAL / "data"
SEED = 0
N_BOOT = 1000
DISC = 1 / np.log2(np.arange(2, 12))


# ------------------------------------------------------------------ models
def load_shimmer():
    from model2vec.sparse import SparseStaticModel
    return SparseStaticModel.from_pretrained("minishlab/shimmer", force_download=False)


def bm25_scores(doc_texts, query_texts, *, stopwords="en", k1=0.9, b=0.4, stem=True):
    """Lucene BM25 (bm25s) over stemmed English; returns a dense float32 (n_queries, n_docs) matrix.

    `stopwords="en"` removes English stopwords (Pyserini's default analyzer); None keeps them.
    """
    import bm25s
    import Stemmer
    stem = Stemmer.Stemmer("english") if stem else None
    t0 = time.perf_counter()
    tok = bm25s.tokenize(list(doc_texts), stopwords=stopwords, stemmer=stem, show_progress=False)
    ret = bm25s.BM25(method="lucene", k1=k1, b=b)
    ret.index(tok, show_progress=False)
    t_index = time.perf_counter() - t0
    qtok = bm25s.tokenize(list(query_texts), stopwords=stopwords, stemmer=stem, return_ids=False, show_progress=False)
    S = np.zeros((len(query_texts), len(doc_texts)), dtype=np.float32)
    t0 = time.perf_counter()
    for i, q in enumerate(qtok):
        q = [t for t in q if t in ret.vocab_dict]
        if q:
            S[i] = ret.get_scores(q)
    return S, {"index_s": round(t_index, 3), "query_scoring_s": round(time.perf_counter() - t0, 3)}


def shimmer_scores(model, doc_texts, query_texts, *, repeats=1):
    """Encode with shimmer and score by dot product. Returns (S dense float32, D csr, Q csr, timing dict)."""
    d_times, q_times = [], []
    D = Q = None
    for _ in range(repeats):
        t0 = time.perf_counter()
        D = model.encode_document(list(doc_texts))
        d_times.append(time.perf_counter() - t0)
        t0 = time.perf_counter()
        Q = model.encode_query(list(query_texts))
        q_times.append(time.perf_counter() - t0)
    S = (Q @ D.T).toarray().astype(np.float32)
    nnz = np.diff(D.indptr)
    timing = {
        "doc_encode_s": round(min(d_times), 4), "doc_encode_s_all": [round(x, 4) for x in d_times],
        "docs_per_s": round(len(doc_texts) / min(d_times), 1),
        "query_encode_s": round(min(q_times), 5), "query_encode_s_all": [round(x, 5) for x in q_times],
        "queries_per_s": round(len(query_texts) / min(q_times), 1),
        "ms_per_query": round(1000 * min(q_times) / len(query_texts), 4),
    }
    nz = {
        "doc_nnz_mean": round(float(nnz.mean()), 2), "doc_nnz_median": float(np.median(nnz)),
        "doc_nnz_p95": round(float(np.percentile(nnz, 95)), 2), "doc_nnz_total": int(nnz.sum()),
        "query_nnz_mean": round(float(np.diff(Q.indptr).mean()), 2),
        "n_docs": D.shape[0], "n_queries": Q.shape[0],
    }
    return S, D, Q, timing, nz


# ------------------------------------------------------------------ ranking
def tie_key(ids):
    """Rank of each id string; trec_eval breaks score ties by document id descending."""
    order = np.argsort(np.array(ids, dtype=object))
    key = np.empty(len(ids), dtype=np.int64)
    key[order] = np.arange(len(ids))
    return key


def topn(S, n=100, exclude=None, tiekey=None):
    """Top-n doc indices per query by score, ties resolved by tiekey (higher key first)."""
    S = S.copy()
    if exclude:
        for qi, di in exclude:
            S[qi, di] = -np.inf
    m = min(n + 50, S.shape[1] - 1)
    top = np.argpartition(-S, m, axis=1)[:, :m]
    ts = np.take_along_axis(S, top, 1)
    o = np.lexsort((-tiekey[top], -ts), axis=1)
    return np.take_along_axis(top, o, 1)[:, :n], S


def fuse_z(Sa, Sb, top_a, top_b, tiekey, n=100):
    """z(a)+z(b) over the union of each arm's top list. z over that per-query candidate set."""
    out = np.zeros((Sa.shape[0], n), dtype=np.int64)
    for i in range(Sa.shape[0]):
        cand = np.union1d(top_a[i], top_b[i])
        a, b = Sa[i, cand].astype(np.float64), Sb[i, cand].astype(np.float64)
        f = (a - a.mean()) / (a.std() + 1e-9) + (b - b.mean()) / (b.std() + 1e-9)
        o = np.lexsort((-tiekey[cand], -f))
        out[i] = cand[o][:n]
    return out


def fuse_zfull(Sa, Sb, tiekey, exclude, n=100):
    """Sensitivity: z over the whole score row (as jev-tag-encoder/rerank.py does), ranking all docs."""
    def z(M):
        M = M.astype(np.float64)
        return (M - M.mean(1, keepdims=True)) / (M.std(1, keepdims=True) + 1e-9)
    F = z(Sa) + z(Sb)
    top, _ = topn(F.astype(np.float32), n, exclude, tiekey)
    return top


def fuse_rrf(top_a, top_b, tiekey, k=60, n=100):
    """Reciprocal rank fusion of two top lists: sum of 1/(k + rank), rank from 1, absent arm adds 0."""
    out = np.zeros((top_a.shape[0], n), dtype=np.int64)
    for i in range(top_a.shape[0]):
        sc = {}
        for lst in (top_a[i], top_b[i]):
            for r, d in enumerate(lst, start=1):
                sc[int(d)] = sc.get(int(d), 0.0) + 1.0 / (k + r)
        cand = np.fromiter(sc.keys(), dtype=np.int64)
        f = np.fromiter(sc.values(), dtype=np.float64)
        o = np.lexsort((-tiekey[cand], -f))
        out[i] = cand[o][:n]
    return out


# ------------------------------------------------------------------ metrics
def metrics(top, qrels_idx, ideal10, npos):
    """Per-query nDCG@10 (linear gain) and R@100."""
    nq = top.shape[0]
    nd, rc = np.zeros(nq), np.zeros(nq)
    for i in range(nq):
        rel = qrels_idx[i]
        g = np.maximum(np.array([rel.get(int(d), 0) for d in top[i, :10]], dtype=float), 0)
        nd[i] = (g * DISC[: len(g)]).sum() / ideal10[i] if ideal10[i] > 0 else 0
        rc[i] = sum(1 for d in top[i, :100] if rel.get(int(d), 0) > 0) / npos[i]
    return nd, rc


def boot_idx(n, n_boot=N_BOOT, seed=SEED):
    return np.random.default_rng(seed).integers(0, n, size=(n_boot, n))


def ci_of(means):
    return [float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))]


def paired_ci(delta, idx):
    """Mean and percentile 95% CI of a per-query delta under a fixed resample index."""
    return {"d": float(delta.mean()), "lo": ci_of(delta[idx].mean(1))[0], "hi": ci_of(delta[idx].mean(1))[1]}


def macro_paired_ci(deltas_by_ds, idx_by_ds):
    """Macro (mean over datasets) delta, resampling queries within each dataset with the same fixed seed."""
    boots = np.mean([deltas_by_ds[d][idx_by_ds[d]].mean(1) for d in deltas_by_ds], axis=0)
    lo, hi = ci_of(boots)
    return {"d": float(np.mean([deltas_by_ds[d].mean() for d in deltas_by_ds])), "lo": lo, "hi": hi}


def r4(x):
    return None if x is None else round(float(x), 4)


def dump(obj, name):
    RESULTS.mkdir(exist_ok=True)
    p = RESULTS / name
    p.write_text(json.dumps(obj, indent=1, sort_keys=False))
    print("wrote", p, flush=True)
