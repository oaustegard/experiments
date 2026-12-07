"""More views from the PubMed sample: BM25 and coverage with document frequencies counted on
1.6M PubMed abstracts instead of the few-thousand-document target corpus, and soft term
coverage of the best single sentence."""
import sys, json, numpy as np, scipy.sparse as sp
from common import *
from feats import Index, sent_split
CACHE = HERE / "cache"
N_PM = 1548490          # abstracts in the sample (sum of pubmed_fetch.log counts)

def build(name, kn=10, thr=0.45):
    corpus, queries, _ = load(name)
    ix = Index(corpus)
    ids = json.load(open(CACHE / f"{name}_ids.json")); qids = ids["qids"]; assert ids["dids"] == ix.dids
    qt = [queries[q] for q in qids]
    Q = ix.qcounts(qt)
    vocab = json.load(open(CACHE / "pm_vocab.json")); T = np.load(CACHE / "pm_vec.npy")[:, 1:]; df = np.load(CACHE / "pm_df.npy")
    T = T / (np.linalg.norm(T, axis=1, keepdims=True) + 1e-9)
    pmix = {s: i for i, s in enumerate(vocab)}
    V = len(ix.V.ix)
    E = np.zeros((V, T.shape[1]), np.float32); has = np.zeros(V, bool); dfv = np.ones(V)
    for s, j in ix.V.ix.items():
        i = pmix.get(s)
        if i is not None: E[j] = T[i]; has[j] = True; dfv[j] = max(df[i], 1)
    idf_pm = np.log(1 + (N_PM - dfv + 0.5) / (dfv + 0.5)).astype(np.float32)
    C = (ix.Cb + 2 * ix.Ct).tocsr()
    out = {}
    out["bm25_pmidf"] = dense(Q @ bm25_doc(C, 1.2, 0.75, idf_pm).T)
    Qb = Q.copy(); Qb.data[:] = 1
    Qw = Qb.multiply(idf_pm[None, :]).tocsr(); qs = np.asarray(Qw.sum(1)) + 1e-9
    P = C.copy(); P.data[:] = 1
    out["cover_pmidf"] = dense(Qw @ P.T) / qs
    # neighbours of query terms
    qterms = np.unique(Q.indices); qterms = qterms[has[qterms]]
    S = E[qterms] @ E.T; S[np.arange(len(qterms)), qterms] = 0
    idx = np.argpartition(-S, kn, axis=1)[:, :kn]
    val = np.take_along_axis(S, idx, 1); val[val < thr] = 0
    N = sp.csr_matrix((val.ravel(), (np.repeat(qterms, kn), idx.ravel())), shape=(V, V), dtype=np.float32); N.eliminate_zeros()
    soft = (P @ N.T).tocsr(); soft.data = np.minimum(soft.data, 1.0); soft = soft.maximum(P)
    out["pm_cover_pmidf"] = dense(Qw @ soft.T) / qs
    # best-sentence soft coverage
    sents, off = [], [0]
    for t, x in zip(ix.titles, ix.texts):
        s = [t] + sent_split(x); sents.extend(s); off.append(len(sents))
    Ps = ix.V.counts([words(s) for s in sents]); Ps.data[:] = 1
    softs = (Ps @ N.T).tocsr(); softs.data = np.minimum(softs.data, 1.0); softs = softs.maximum(Ps)
    Qi = Qb.multiply(ix.idf[None, :]).tocsr(); qi = np.asarray(Qi.sum(1)) + 1e-9
    starts = np.array(off[:-1])
    best = np.zeros((len(qt), len(ix.dids)), np.float32)
    for lo in range(0, len(qt), 256):
        M = dense(Qi[lo:lo + 256] @ softs.T) / qi[lo:lo + 256]
        best[lo:lo + 256] = np.maximum.reduceat(M, starts, axis=1)
    out["pm_sent_cover"] = best
    np.savez(CACHE / f"{name}_pm2views.npz", **{k: np.asarray(v, np.float32) for k, v in out.items()})

if __name__ == "__main__":
    build(sys.argv[1])
