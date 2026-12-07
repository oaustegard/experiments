"""Second pass: pseudo-relevance feedback from the fused first-pass ranking (no labels).
The top-k fused documents form a weighted centroid in TF-IDF and LSA space; every document is
scored against it and the result is added to the first-pass score."""
import sys, json, numpy as np, scipy.sparse as sp
from common import *
from feats import Index
from fuse import Data, fast_ndcg, combine
CACHE = HERE / "cache"

def doc_spaces(name):
    corpus, _, _ = load(name)
    ix = Index(corpus)
    return ix.X, ix.Z

def feedback(F, X, Zl, k=10, temp=1.0):
    nq, nd = F.shape
    top = np.argpartition(-F, k, axis=1)[:, :k]
    sc = np.take_along_axis(F, top, 1)
    w = np.exp((sc - sc.max(1, keepdims=True)) / temp); w /= w.sum(1, keepdims=True)
    Wq = sp.csr_matrix((w.ravel(), (np.repeat(np.arange(nq), k), top.ravel())), shape=(nq, nd), dtype=np.float32)
    r_tfidf = dense((Wq @ X) @ X.T)
    Cz = Wq @ Zl; Cz /= np.linalg.norm(Cz, axis=1, keepdims=True) + 1e-9
    r_lsa = Cz @ Zl.T
    return zrow(r_tfidf), zrow(r_lsa)

def apply(F, X, Zl, cfg):
    Fz = zrow(F)
    a, b = feedback(Fz, X, Zl, cfg["k"], cfg["temp"])
    return Fz + cfg["a"] * a + cfg["b"] * b

def tune(D, F, X, Zl, r, G):
    Fz = zrow(F)
    best, cfg = fast_ndcg(D.mask(Fz[r].copy(), r), G), dict(k=10, temp=1.0, a=0.0, b=0.0)
    print("first pass", round(best, 2))
    for k in (5, 10, 20, 40):
        for temp in (0.5, 1.0, 3.0):
            A, B = feedback(Fz[r], X, Zl, k, temp)
            for a in (0, .1, .2, .3, .5, .75, 1.0):
                for b in (0, .1, .2, .3, .5, .75, 1.0):
                    s = fast_ndcg(D.mask(Fz[r] + a * A + b * B, r), G)
                    if s > best + 1e-6: best, cfg = s, dict(k=k, temp=temp, a=a, b=b)
    return cfg, best

if __name__ == "__main__":
    name = sys.argv[1]
    D = Data(name); w = json.load(open(CACHE / f"{name}_tierA_w.json"))
    X, Zl = doc_spaces(name)
    F = D.mask(combine(D.Z, w, slice(None)), np.arange(len(D.qids)))
    log = {}
    # tune on dev when there is one (graded labels like test), else on train
    split = "dev" if "dev" in D.qrels else "train"
    r, G = D.gains(split)
    cfg, best = tune(D, F, X, Zl, r, G)
    print(split, cfg, round(best, 2))
    rng = np.random.RandomState(0); perm = rng.permutation(len(r)); h = len(r) // 2
    gains = []
    for a, b in ((perm[:h], perm[h:]), (perm[h:], perm[:h])):
        c2, _ = tune(D, F, X, Zl, r[a], G[a])
        before = fast_ndcg(D.mask(zrow(F)[r[b]].copy(), r[b]), G[b]); after = fast_ndcg(D.mask(apply(F[r[b]], X, Zl, c2), r[b]), G[b])
        gains.append(after - before)
        print(" half-fit", c2, "other half:", round(before, 2), "->", round(after, 2))
    log = {"tuned_on": split, "config": cfg, "fit_score": best, "heldout_half_gains": gains}
    if np.mean(gains) < 0.2:
        cfg = dict(k=10, temp=1.0, a=0.0, b=0.0); log["used"] = False
    else:
        log["used"] = True
    json.dump(cfg, open(CACHE / f"{name}_second.json", "w")); json.dump(log, open(CACHE / f"{name}_second_log.json", "w"))
    print(log)
