"""Label-free query x document score views for SciFact and NFCorpus.

Each view is a dense (n_queries x n_docs) float32 matrix built from sparse counts and
corpus statistics only. Nothing here reads a qrels file.
"""
import numpy as np
import scipy.sparse as sp
from sklearn.decomposition import TruncatedSVD

from common import *


def sent_split(text):
    import re
    return [s for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


class Index:
    def __init__(self, corpus, title_w=2):
        self.dids = list(corpus)
        self.titles = [corpus[d]["title"] for d in self.dids]
        self.texts = [corpus[d]["text"] for d in self.dids]
        tt = [words(t) for t in self.titles]
        bt = [words(t) for t in self.texts]
        self.V = Vocab()
        self.Ct = self.V.fit_counts(tt)
        self.Cb = self.V.fit_counts(bt)
        self.Ct = sp.csr_matrix((self.Ct.data, self.Ct.indices, self.Ct.indptr), shape=self.Cb.shape)
        self.tt, self.bt = tt, bt
        # unstemmed
        self.Vr = Vocab()
        self.Cr = self.Vr.fit_counts([words(a + " " + b, stem=False) for a, b in zip(self.titles, self.texts)])
        # bigrams
        self.V2 = Vocab()
        C2 = self.V2.fit_counts([bigrams(a) + bigrams(b) for a, b in zip(tt, bt)])
        self.C2 = C2
        # char n-grams
        self.V3 = Vocab()
        C3 = self.V3.fit_counts([chargrams(a + " " + b) for a, b in zip(self.titles, self.texts)])
        self.keep3 = np.asarray((C3 > 0).sum(0)).ravel() >= 2
        self.X3, self.idf3 = tfidf_l2(C3[:, self.keep3])
        # tf-idf + LSA
        self.C = (self.Cb + title_w * self.Ct).tocsr()
        self.X, self.idfx = tfidf_l2(self.C)
        self.svd = TruncatedSVD(300, random_state=0).fit(self.X)
        Z = self.svd.transform(self.X)
        self.Z = Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-9)
        self.idf = idf_bm25(self.C)

    def qcounts(self, qtexts):
        self.qt = [words(q) for q in qtexts]
        return self.V.counts(self.qt)

    def views(self, qtexts, bm=(0.9, 0.4), title_w=2, prf=(10, 20, 0.5), mu=1000):
        """Return {name: scores}. bm = (k1, b)."""
        out = {}
        Q = self.qcounts(qtexts)
        k1, b = bm
        C = (self.Cb + title_w * self.Ct).tocsr()
        W = bm25_doc(C, k1, b, self.idf)
        out["bm25"] = dense(Q @ W.T)
        out["bm25_title"] = dense(Q @ bm25_doc(self.Ct, k1, b, self.idf).T)
        out["bm25_body"] = dense(Q @ bm25_doc(self.Cb, k1, b, self.idf).T)
        Qr = self.Vr.counts([words(q, stem=False) for q in qtexts])
        out["bm25_raw"] = dense(Qr @ bm25_doc(self.Cr, k1, b).T)
        Q2 = self.V2.counts([bigrams(t) for t in self.qt])
        out["bm25_bi"] = dense(Q2 @ bm25_doc(self.C2, k1, b).T)
        Q3 = self.V3.counts([chargrams(q) for q in qtexts])[:, self.keep3]
        Xq3, _ = tfidf_l2(Q3, self.idf3)
        out["char"] = dense(Xq3 @ self.X3.T)
        Xq, _ = tfidf_l2(Q, self.idfx)
        out["cos"] = dense(Xq @ self.X.T)
        Zq = self.svd.transform(Xq)
        Zq /= np.linalg.norm(Zq, axis=1, keepdims=True) + 1e-9
        out["lsa"] = Zq @ self.Z.T
        # coverage: idf-weighted share of query terms present in the doc
        Qb = Q.copy(); Qb.data[:] = 1
        Qw = Qb.multiply(self.idf[None, :]).tocsr()
        P = C.copy(); P.data[:] = 1
        out["cover"] = dense(Qw @ P.T) / (np.asarray(Qw.sum(1)) + 1e-9)
        # Dirichlet query likelihood
        cf = np.asarray(C.sum(0)).ravel(); pc = cf / cf.sum()
        dl = np.asarray(C.sum(1)).ravel()
        # sum_t q_t log(1 + c(t,d)/(mu p_t)) + |q| log(mu/(mu+dl))
        L = C.copy(); L.data = np.log1p(L.data / (mu * pc[L.indices]))
        out["ql"] = dense(Q @ L.T) + np.asarray(Q.sum(1)) * np.log(mu / (mu + dl))[None, :]
        # RM3-style feedback on the BM25 ranking
        fb_docs, fb_terms, lam = prf
        out["rm3"] = self.rm3(Q, out["bm25"], W, fb_docs, fb_terms, lam)
        # doc-neighbour smoothing of BM25 (cluster hypothesis)
        out["nbr"] = self.neighbour_smooth(out["bm25"])
        return {k: np.asarray(v, dtype=np.float32) for k, v in out.items()}

    def rm3(self, Q, S, W, fb_docs, fb_terms, lam):
        nq = Q.shape[0]
        top = np.argpartition(-S, fb_docs, axis=1)[:, :fb_docs]
        X = self.X
        rows, cols, vals = [], [], []
        for i in range(nq):
            sc = S[i, top[i]]
            w = np.exp((sc - sc.max()) / (sc.std() + 1e-9))
            w /= w.sum()
            m = np.asarray(X[top[i]].multiply(w[:, None]).sum(0)).ravel()
            idx = np.argpartition(-m, fb_terms)[:fb_terms]
            v = m[idx] / (m[idx].sum() + 1e-9)
            rows.extend([i] * len(idx)); cols.extend(idx); vals.extend(v)
        E = sp.csr_matrix((vals, (rows, cols)), shape=Q.shape, dtype=np.float32)
        Qn = sp.diags(1 / (np.asarray(Q.sum(1)).ravel() + 1e-9)) @ Q
        Qe = (1 - lam) * Qn + lam * E
        return dense(Qe @ W.T)

    def doc_knn(self, k=10):
        if getattr(self, "_knn", None) is not None and self._knn[0] == k:
            return self._knn[1]
        D = dense(self.X @ self.X.T)
        np.fill_diagonal(D, 0)
        idx = np.argpartition(-D, k, axis=1)[:, :k]
        rows = np.repeat(np.arange(D.shape[0]), k)
        vals = np.take_along_axis(D, idx, 1).ravel()
        K = sp.csr_matrix((vals, (rows, idx.ravel())), shape=D.shape, dtype=np.float32)
        K = sp.diags(1 / (np.asarray(K.sum(1)).ravel() + 1e-9)) @ K
        self._knn = (k, K)
        return K

    def neighbour_smooth(self, S, k=10):
        K = self.doc_knn(k)
        return np.asarray((K @ S.T).T)
