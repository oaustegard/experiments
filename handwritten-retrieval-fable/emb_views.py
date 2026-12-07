"""Views that use the PubMed PPMI-SVD term vectors (external, non-neural):
centroid cosine, neighbour-expanded BM25, and soft term coverage."""
import sys, json, numpy as np, scipy.sparse as sp
from common import *
from feats import Index
CACHE = HERE / "cache"

def build(name, kn=10, thr=0.45, drop_first=True):
    corpus, queries, qrels = load(name)
    ix = Index(corpus)
    ids = json.load(open(CACHE / f"{name}_ids.json")); qids = ids["qids"]; assert ids["dids"] == ix.dids
    qt = [queries[q] for q in qids]
    Q = ix.qcounts(qt)
    vocab = json.load(open(CACHE / "pm_vocab.json")); T = np.load(CACHE / "pm_vec.npy")
    if drop_first: T = T[:, 1:]
    T = T / (np.linalg.norm(T, axis=1, keepdims=True) + 1e-9)
    pmix = {s: i for i, s in enumerate(vocab)}
    V = len(ix.V.ix)
    E = np.zeros((V, T.shape[1]), np.float32); has = np.zeros(V, bool)
    for s, j in ix.V.ix.items():
        i = pmix.get(s)
        if i is not None: E[j] = T[i]; has[j] = True
    C = (ix.Cb + 2 * ix.Ct).tocsr()
    idf = ix.idf
    out = {}
    # centroid cosine
    def cent(M):
        Wt = M.copy().astype(np.float32); Wt.data = 1 + np.log(Wt.data)
        Z = (Wt.multiply(idf[None, :]).tocsr()) @ E
        return Z / (np.linalg.norm(Z, axis=1, keepdims=True) + 1e-9)
    out["pm_emb"] = cent(Q) @ cent(C).T
    # term neighbours among the terms the queries use
    qterms = np.unique(Q.indices); qterms = qterms[has[qterms]]
    S = E[qterms] @ E.T                                    # |qterms| x V
    S[np.arange(len(qterms)), qterms] = 0
    idx = np.argpartition(-S, kn, axis=1)[:, :kn]
    val = np.take_along_axis(S, idx, 1); val[val < thr] = 0
    N = sp.csr_matrix((val.ravel(), (np.repeat(qterms, kn), idx.ravel())), shape=(V, V), dtype=np.float32)
    N.eliminate_zeros()
    W = bm25_doc(C, 1.2, 0.75, idf)
    Qb = Q.copy(); Qb.data[:] = 1
    for p in (1, 2):
        Np = N.copy(); Np.data = Np.data ** p
        out[f"pm_exp{p}"] = dense((Qb @ Np) @ W.T)         # expansion terms only
    # soft coverage: a query term counts as present if the doc holds it or close neighbours
    P = C.copy(); P.data[:] = 1
    soft = (P @ N.T).tocsr(); soft.data = np.minimum(soft.data, 1.0)
    soft = soft.maximum(P)
    Qw = Qb.multiply(idf[None, :]).tocsr()
    out["pm_cover"] = dense(Qw @ soft.T) / (np.asarray(Qw.sum(1)) + 1e-9)
    # soft BM25: neighbour terms in the doc add fractional term frequency to the query term
    dl = np.asarray(C.sum(1)).ravel(); avg = dl.mean()
    for tag, kn2, thr2, p in (("", 10, 0.45, 1), ("_b", 25, 0.35, 2), ("_c", 5, 0.55, 1)):
        idx = np.argpartition(-S, kn2, axis=1)[:, :kn2]
        val = np.take_along_axis(S, idx, 1).copy(); val[val < thr2] = 0; val = val ** p
        N2 = sp.csr_matrix((val.ravel(), (np.repeat(qterms, kn2), idx.ravel())), shape=(V, V), dtype=np.float32); N2.eliminate_zeros()
        Cs = (C @ N2.T + C).tocsr()
        rows = np.repeat(np.arange(Cs.shape[0]), np.diff(Cs.indptr))
        Ws = Cs.copy(); Ws.data = Cs.data * 2.2 / (Cs.data + 1.2 * (0.25 + 0.75 * dl[rows] / avg)) * idf[Cs.indices]
        out["pm_sbm25" + tag] = dense(Qb @ Ws.T)
        soft2 = (P @ N2.T).tocsr(); soft2.data = np.minimum(soft2.data, 1.0); soft2 = soft2.maximum(P)
        out["pm_cover" + tag] = dense(Qw @ soft2.T) / (np.asarray(Qw.sum(1)) + 1e-9)
    np.savez(CACHE / f"{name}_pmviews.npz", **{k: np.asarray(v, np.float32) for k, v in out.items()})

if __name__ == "__main__":
    build(sys.argv[1])
