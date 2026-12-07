"""ArguAna: find the counter-argument to an argument.

Every ArguAna query is itself a passage of the corpus, and every relevant
document is the one reply written against that passage. So retrieval is posed
as a matching problem over the whole corpus:

1. Similarity M between every pair of passages: word TF-IDF (optionally
   reweighted by debate-local document frequency) averaged with character
   n-gram TF-IDF.
2. A pair prior that one side is a point (opens with a short heading) and the
   other is a reply (no heading). Read from the text layout only.
3. Sinkhorn normalisation of exp(M / t) * prior, so a reply that fits another
   argument better loses mass for this one.
4. Rank the query's row, penalising columns that look like points.

No ids, no titles and no qrels are read by the scorer. Query ids are used only
to split the queries into a tuning half (A) and a held-out half (B).
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

import numpy as np
import scipy.sparse as sp
import torch
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (load, tokenize, run_from_scores, ndcg10, split_half, save_json, HERE)  # noqa: E402

torch.set_num_threads(4)


def heading(t: str, L=160):
    m = re.match(r"^(.{3,%d}?\S)  +\S" % L, t)
    if not m:
        return None
    h = m.group(1)
    return None if re.search(r"[.?!][\"”’)]?\s+[A-Z“\"]", h) else h


def pointness(t: str) -> float:
    """1.0: opens with an unpunctuated heading; 0.5: heading ending in a full stop; 0: none."""
    h = heading(t)
    if h is None:
        return 0.0
    return 0.5 if re.search(r"[.?!\]][\"”’)]?$", h) else 1.0


class ArguAna:
    def __init__(self):
        corpus, queries, qrels = load("arguana")
        self.test = qrels["test"]
        self.qids = list(self.test)
        self.queries = queries
        self.dids = [d["_id"] for d in corpus]
        self.texts = [d["text"] for d in corpus]
        self.N = len(self.texts)
        tm = {}
        for i, t in enumerate(self.texts):
            tm.setdefault(t, []).append(i)
        self.tm = tm
        # the query passage and its exact-text copies are never returned
        self.excl = {q: {self.dids[i] for i in tm.get(queries[q], [])} for q in self.qids}
        self.qdoc = np.array([tm[queries[q]][0] for q in self.qids])
        mask = np.zeros((self.N, self.N), bool)
        np.fill_diagonal(mask, True)
        for ix in tm.values():
            if len(ix) > 1:
                mask[np.ix_(ix, ix)] = True
        self.mask = mask
        self.P = np.array([pointness(t) for t in self.texts])
        self.A, self.B = split_half(self.qids)
        t0 = time.time()
        self.X = TfidfVectorizer(tokenizer=tokenize, lowercase=False, sublinear_tf=True,
                                 token_pattern=None).fit_transform(self.texts).tocsr()
        self.Xc = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True,
                                  min_df=2).fit_transform(self.texts).tocsr()
        cache = HERE / "results" / "runs"
        cache.mkdir(parents=True, exist_ok=True)
        if (cache / "arg_Sw.npy").exists():
            self.Sw = np.load(cache / "arg_Sw.npy")
            self.Sc = np.load(cache / "arg_Sc.npy")
        else:
            self.Sw = (self.X @ self.X.T).toarray().astype(np.float32)
            self.Sc = (self.Xc @ self.Xc.T).toarray().astype(np.float32)
            np.save(cache / "arg_Sw.npy", self.Sw)
            np.save(cache / "arg_Sc.npy", self.Sc)
        print(f"[arguana] views built in {time.time() - t0:.0f}s", file=sys.stderr)

    # ---- similarity refinements -------------------------------------------------
    def knn_adj(self, S, K):
        S2 = np.where(self.mask, -1, S)
        idx = np.argpartition(-S2, K, axis=1)[:, :K]
        r = np.repeat(np.arange(self.N), K)
        return sp.csr_matrix((np.ones(self.N * K, np.float32), (r, idx.ravel())), shape=(self.N, self.N))

    def local_sim(self, X, S, K, alpha):
        """Down-weight a passage's terms by how many of its K nearest passages share them."""
        X = X.copy()
        X.sort_indices()
        B = X.copy()
        B.data[:] = 1
        ldf = (self.knn_adj(S, K) @ B).tocsr()
        # read ldf at X's nonzeros
        rows = np.repeat(np.arange(X.shape[0]), np.diff(X.indptr))
        vals = np.asarray(ldf[rows, X.indices]).ravel()
        W = X.copy()
        W.data = X.data / (1 + alpha * vals / K)
        S2 = (normalize(W) @ normalize(X).T).toarray().astype(np.float32)
        return (S2 + S2.T) / 2

    # ---- matching -----------------------------------------------------------------
    def sinkhorn(self, M, t=0.02, it=15, gamma=2.0, eps=0.02):
        P = torch.from_numpy(self.P).double()
        pair = P[:, None] * (1 - P[None, :]) + (1 - P[:, None]) * P[None, :]
        L = torch.from_numpy(M).double() / t + gamma * torch.log(eps + pair)
        L[torch.from_numpy(self.mask)] = -1e9
        for _ in range(it):
            L = L - torch.logsumexp(L, 1, keepdim=True)
            L = L - torch.logsumexp(L, 0, keepdim=True)
        return L.numpy()

    def scores(self, L, beta=6.0):
        return L[self.qdoc] + beta * np.log(1 - 0.999 * self.P)[None, :]

    def evaluate(self, S, name="", quiet=False):
        run = run_from_scores(S, self.qids, self.dids, exclude=self.excl)
        m, pq = ndcg10(run, self.test, per_query=True)
        a = float(np.mean([pq[q] for q in self.A]))
        b = float(np.mean([pq[q] for q in self.B]))
        if not quiet:
            print(f"{name:48s} full {m:.2f}  A {a:.2f}  B {b:.2f}", flush=True)
        return {"full": m, "A": a, "B": b, "per_query": pq}


def build_views(E) -> dict:
    """Passage-passage cosine matrices: stemmed words, char_wb 3-5, LSA-300 over words."""
    from sklearn.decomposition import TruncatedSVD
    cache = HERE / "results" / "runs" / "arg_lsa.npy"
    if cache.exists():
        lsa = np.load(cache)
    else:
        Z = normalize(TruncatedSVD(300, random_state=0).fit_transform(E.X))
        lsa = (Z @ Z.T).astype(np.float32)
        np.save(cache, lsa)
    return {"word": E.Sw, "charwb": E.Sc, "lsa": lsa}


def unit_scale(E, S, top=20):
    """Put a view on a common scale: centre and scale by the per-row top-`top` similarities."""
    S2 = np.where(E.mask, -1, S)
    t = -np.partition(-S2, top, axis=1)[:, :top]
    return (S - np.median(t)) / t.std()


def evaluate_pairs(E, S_rows, rows, partner):
    """nDCG@10 for passages from the original training/validation split, scored like test queries.

    rows: corpus indices used as queries; partner: row -> its reply's corpus index. A single
    relevant document, so nDCG@10 = 1/log2(rank+2) when the reply is in the top 10.
    """
    vals = []
    for r, i in enumerate(rows):
        s = S_rows[r].copy()
        s[E.mask[i]] = -np.inf
        rank = int((s > s[partner[i]]).sum())
        vals.append(100 / np.log2(rank + 2) if rank < 10 else 0.0)
    return float(np.mean(vals))


if __name__ == "__main__":
    E = ArguAna()
    V = build_views(E)
    di = {d: i for i, d in enumerate(E.dids)}
    pairs = {di[d]: di[d[:-1] + "b"] for d in E.dids
             if not d.startswith("test-") and d.endswith("a") and d[:-1] + "b" in di}
    prow = np.array(sorted(pairs))
    pen = 6 * np.log(1 - 0.999 * E.P)[None, :]
    res = {}

    def record(name, Sfull):
        r = E.evaluate(Sfull[E.qdoc], name)
        r["train_split_pairs"] = evaluate_pairs(E, Sfull[prow], prow, pairs)
        print(f"{'':48s} training/validation-split pairs (n={len(prow)}): {r['train_split_pairs']:.2f}")
        res[name] = {k: v for k, v in r.items() if k != "per_query"}
        res[name]["n_train_split_pairs"] = len(prow)
        return r

    record("word_tfidf", E.Sw)
    record("word_tfidf_point_penalty", E.Sw + pen)
    M2 = ((E.Sw + E.Sc) / 2).astype(np.float32)
    record("word_char_sinkhorn", E.sinkhorn(M2, t=0.02) + pen)
    M3 = (sum(unit_scale(E, V[k]) for k in ("word", "charwb", "lsa")) / 3).astype(np.float32)
    record("word_char_lsa_no_matching", M3 + pen)
    final = record("word_char_lsa_sinkhorn", E.sinkhorn(M3, t=0.25) + pen)
    save_json(res, HERE / "results" / "arguana.json")
    save_json(final["per_query"], HERE / "results" / "arguana_per_query.json")
