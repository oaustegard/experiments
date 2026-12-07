"""ArguAna: shared-nearest-neighbour view. Two passages of one debate have nearly the same
neighbour set, so the overlap of their k-nearest-neighbour lists marks debate membership
without reading ids."""
import json, numpy as np, scipy.sparse as sp
from common import *
from arguana import CACHE

def build(ks=(10, 20, 40)):
    corpus, queries, _ = load("arguana")
    m = json.load(open(CACHE / "arg2_ids.json")); rids, nd = m["rids"], m["nd"]
    A = np.load(CACHE / "arg2_A.npy")
    text = [corpus[d]["text"] for d in rids[:nd]] + [queries[q] for q in rids[nd:]]
    V = Vocab(); C = V.fit_counts([words(t) for t in text]); X, _ = tfidf_l2(C)
    S = dense(X @ X[:nd].T)                       # every passage against the corpus
    out = {}
    for k in ks:
        idx = np.argpartition(-S, k, axis=1)[:, :k]          # includes the passage itself when it is in the corpus
        K = sp.csr_matrix((np.ones(idx.size, np.float32), (np.repeat(np.arange(len(rids)), k), idx.ravel())), shape=(len(rids), nd))
        out[f"snn{k}"] = dense(K[A] @ K[:nd].T)
    np.savez(CACHE / "arg2_snn.npz", **out)
    return S

if __name__ == "__main__":
    S = build()
    m = json.load(open(CACHE / "arg2_ids.json")); rids, nd = m["rids"], m["nd"]
    deb = np.array([d.rsplit("-", 1)[0] for d in rids[:nd]])
    tr = np.array([i for i, d in enumerate(rids[:nd]) if d.startswith("training")])
    S2 = S[tr].copy(); S2[np.arange(len(tr)), tr] = -1
    idx = np.argsort(-S2, axis=1)[:, :10]
    print("share of 10 nearest neighbours in the same debate (training ids):", float((deb[idx] == deb[tr][:, None]).mean()))
