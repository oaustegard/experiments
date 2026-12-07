"""Shared pieces: BEIR loading, tokenising, sparse BM25 / TF-IDF matrices, nDCG@10.

No neural inference anywhere: everything here is counting, weighting and sparse
matrix products.
"""
import json
import re
from pathlib import Path

import numpy as np
import pytrec_eval
import scipy.sparse as sp
import Stemmer

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
RESULTS = HERE / "results"

_stem = Stemmer.Stemmer("english")
_tok = re.compile(r"[a-z0-9]+")

STOP = set(
    """a about above after again against all am an and any are aren as at be because been
before being below between both but by can cannot could couldn did didn do does doesn doing don
down during each few for from further had hadn has hasn have haven having he her here hers
herself him himself his how i if in into is isn it its itself let me more most mustn my myself
no nor not of off on once only or other ought our ours ourselves out over own same shan she
should shouldn so some such than that the their theirs them themselves then there these they
this those through to too under until up very was wasn we were weren what when where which
while who whom why with won would wouldn you your yours yourself yourselves s t d ll m re ve""".split()
)


def load(name):
    """Return corpus {id: {title, text}}, queries {id: text}, qrels {split: {qid: {did: rel}}}."""
    d = DATA / name
    corpus = {}
    for line in open(d / "corpus.jsonl"):
        r = json.loads(line)
        corpus[r["_id"]] = {"title": r.get("title", ""), "text": r["text"]}
    queries = {}
    for line in open(d / "queries.jsonl"):
        r = json.loads(line)
        queries[r["_id"]] = r["text"]
    qrels = {}
    for f in sorted((d / "qrels").glob("*.tsv")):
        q = {}
        for i, line in enumerate(open(f)):
            if i == 0:
                continue
            a, b, s = line.rstrip("\n").split("\t")
            q.setdefault(a, {})[b] = int(s)
        qrels[f.stem] = q
    return corpus, queries, qrels


def words(text, stop=True, stem=True):
    t = _tok.findall(text.lower())
    if stop:
        t = [w for w in t if w not in STOP]
    if stem:
        t = _stem.stemWords(t)
    return t


def bigrams(toks):
    return [a + "_" + b for a, b in zip(toks, toks[1:])]


def chargrams(text, lo=4, hi=5):
    s = " " + " ".join(_tok.findall(text.lower())) + " "
    out = []
    for n in range(lo, hi + 1):
        out.extend(s[i : i + n] for i in range(len(s) - n + 1))
    return out


class Vocab:
    """Token lists -> CSR count matrices over a vocabulary fixed by the first call."""

    def __init__(self):
        self.ix = {}

    def fit_counts(self, docs):
        return self._counts(docs, grow=True)

    def counts(self, docs):
        return self._counts(docs, grow=False)

    def _counts(self, docs, grow):
        rows, cols, vals = [], [], []
        ix = self.ix
        for i, toks in enumerate(docs):
            c = {}
            for t in toks:
                j = ix.get(t)
                if j is None:
                    if not grow:
                        continue
                    j = ix[t] = len(ix)
                c[j] = c.get(j, 0) + 1
            rows.extend([i] * len(c))
            cols.extend(c.keys())
            vals.extend(c.values())
        return sp.csr_matrix((vals, (rows, cols)), shape=(len(docs), len(ix)), dtype=np.float32)


def idf_bm25(C):
    n = C.shape[0]
    df = np.asarray((C > 0).sum(0)).ravel()
    return np.log(1 + (n - df + 0.5) / (df + 0.5)).astype(np.float32)


def bm25_doc(C, k1=1.2, b=0.75, idf=None):
    """Document-side BM25 weights, so that score = Q @ W.T with Q a (binary or tf) query matrix."""
    C = C.tocsr().astype(np.float32)
    dl = np.asarray(C.sum(1)).ravel()
    avg = dl.mean() if dl.size else 1.0
    if idf is None:
        idf = idf_bm25(C)
    W = C.copy()
    rows = np.repeat(np.arange(C.shape[0]), np.diff(C.indptr))
    norm = k1 * (1 - b + b * dl[rows] / avg)
    W.data = C.data * (k1 + 1) / (C.data + norm) * idf[C.indices]
    return W


def tfidf_l2(C, idf=None, sublinear=True):
    C = C.tocsr().astype(np.float32).copy()
    if idf is None:
        n = C.shape[0]
        df = np.asarray((C > 0).sum(0)).ravel()
        idf = (np.log((1 + n) / (1 + df)) + 1).astype(np.float32)
    if sublinear:
        C.data = 1 + np.log(C.data)
    C = C.multiply(idf[None, :]).tocsr()
    nrm = np.sqrt(np.asarray(C.multiply(C).sum(1)).ravel())
    nrm[nrm == 0] = 1
    return sp.diags(1 / nrm) @ C, idf


def dense(M):
    return np.asarray(M.todense()) if sp.issparse(M) else np.asarray(M)


def zrow(S):
    """Row-wise z-score so that scores from different views can be added."""
    S = np.asarray(S, dtype=np.float32)
    return (S - S.mean(1, keepdims=True)) / (S.std(1, keepdims=True) + 1e-9)


def topk_run(S, qids, dids, k=100, drop_self=True):
    """Score matrix -> {qid: {did: score}}, dropping a doc whose id equals the query id."""
    run = {}
    dids = np.asarray(dids)
    kk = min(k + 1, S.shape[1])
    part = np.argpartition(-S, kk - 1, axis=1)[:, :kk]
    for i, q in enumerate(qids):
        idx = part[i]
        idx = idx[np.argsort(-S[i, idx], kind="stable")]
        r = {}
        for j in idx:
            if drop_self and dids[j] == q:
                continue
            r[str(dids[j])] = float(S[i, j])
            if len(r) == k:
                break
        run[q] = r
    return run


def ndcg10(qrels, run, per_query=False):
    """pytrec_eval ndcg_cut.10 on a 0-100 scale, averaged over the queries in qrels."""
    run = {q: {d: s for d, s in r.items() if d != q} for q, r in run.items() if q in qrels}
    for q in qrels:
        run.setdefault(q, {})
    ev = pytrec_eval.RelevanceEvaluator(qrels, {"ndcg_cut.10"})
    res = ev.evaluate(run)
    per = {q: 100 * v["ndcg_cut_10"] for q, v in res.items()}
    mean = float(np.mean(list(per.values())))
    return (mean, per) if per_query else mean


def save_json(name, obj):
    RESULTS.mkdir(exist_ok=True)
    with open(RESULTS / name, "w") as f:
        json.dump(obj, f, indent=1, sort_keys=True)
