"""Tier A: weighted sum of row-standardised label-free views; weights by coordinate ascent."""
import sys, json, numpy as np
from common import *

# View files left out per dataset, decided on train CV: the pm2 views (PubMed-idf BM25, best-sentence
# soft coverage) took SciFact 5-fold CV from 73.01 to 72.63, and NFCorpus dev from 34.31 to 34.50.
SKIP = {"scifact": ("pm2views.npz",)}

class Data:
    def __init__(self, name):
        self.name = name
        _, self.queries, self.qrels = load(name)
        ids = json.load(open(HERE/"cache"/f"{name}_ids.json"))
        self.qids, self.dids = ids["qids"], ids["dids"]
        self.qpos = {q:i for i,q in enumerate(self.qids)}; self.dpos = {d:i for i,d in enumerate(self.dids)}
        z = np.load(HERE/"cache"/f"{name}_views.npz")
        self.raw = {k: z[k] for k in z.files}
        for f in sorted((HERE/"cache").glob(f"{name}_*views.npz")):
            if f.name != f"{name}_views.npz" and f.name.split("_")[1] not in SKIP.get(name, ()):
                z = np.load(f); self.raw.update({k: z[k] for k in z.files})
        self.selfmask = [(self.qpos[q], self.dpos[q]) for q in self.qids if q in self.dpos]
        self.Z = {k: zrow(v) for k,v in self.raw.items()}
    def rows(self, split):
        return np.array([self.qpos[q] for q in self.qrels[split] if q in self.qpos])
    def gains(self, split):
        r = self.rows(split); G = np.zeros((len(r), len(self.dids)), np.float32)
        for i,q in enumerate(self.qrels[split]):
            if q not in self.qpos: continue
            for d,s in self.qrels[split][q].items():
                if d in self.dpos: G[i, self.dpos[d]] = s
        return r, G
    def mask(self, S, rows):
        rp = {r:i for i,r in enumerate(rows)}
        for q,d in self.selfmask:
            if q in rp: S[rp[q], d] = -1e9
        return S

def fast_ndcg(S, G, per=False):
    top = np.argpartition(-S, 10, axis=1)[:, :10]
    sc = np.take_along_axis(S, top, 1); o = np.argsort(-sc, axis=1, kind="stable")
    top = np.take_along_axis(top, o, 1)
    g = np.take_along_axis(G, top, 1)
    disc = 1/np.log2(np.arange(2, 12))
    ideal = -np.sort(-G, axis=1)[:, :10]
    v = (g*disc).sum(1) / np.maximum((ideal*disc).sum(1), 1e-9)
    return v*100 if per else float(v.mean()*100)

def combine(Z, w, rows):
    return sum(wk * Z[k][rows] for k, wk in w.items() if wk != 0)

def ascend(D, rows, G, names, init=None, rounds=3, grid=(0, .1, .2, .35, .5, .75, 1, 1.5, 2, 3, 4, 6), parts=None):
    """Coordinate ascent on view weights. parts: optional list of (index array into rows, weight)
    so the objective is a weighted mean of nDCG@10 over several query groups."""
    w = dict(init or {names[0]: 1.0})
    for n in names: w.setdefault(n, 0.0)
    Zr = {k: D.Z[k][rows] for k in names}
    parts = parts or [(np.arange(len(rows)), 1.0)]
    def obj(S):
        S = D.mask(S, rows)
        v = fast_ndcg(S, G, per=True)
        return float(sum(wt * v[ix].mean() for ix, wt in parts) / sum(wt for _, wt in parts))
    S = combine(Zr, w, slice(None)).astype(np.float32)
    best = obj(S.copy())
    for _ in range(rounds):
        for n in names:
            for g in grid:
                if g == w[n]: continue
                if not any(v for k, v in w.items() if k != n) and g == 0: continue
                S2 = S + (g - w[n]) * Zr[n]
                s = obj(S2.copy())
                if s > best + 1e-6: best, S = s, S2; w[n] = g
    return w, best

if __name__ == "__main__":
    name = sys.argv[1]
    D = Data(name)
    names = list(D.raw)
    r, G = D.gains("train")
    print({k: round(fast_ndcg(D.mask(D.Z[k][r].copy(), r), G), 2) for k in names})
    w, best = ascend(D, r, G, names, init={"bm25": 1.0})
    print("train fit", round(best, 2), {k: v for k, v in w.items() if v}, flush=True)
    out = {"train_fit": w}
    if "dev" not in D.qrels:
        rng = np.random.RandomState(0); perm = rng.permutation(len(r)); folds = np.array_split(perm, 5)
        cv = []
        for f in folds:
            tr = np.setdiff1d(perm, f)
            wf, _ = ascend(D, r[tr], G[tr], names, init={"bm25": 1.0}, rounds=2)
            cv.append(fast_ndcg(D.mask(combine(D.Z, wf, r[f]), r[f]), G[f]))
        print("cv", np.round(cv, 2), round(float(np.average(cv, weights=[len(f) for f in folds])), 2))
        out["cv"] = float(np.average(cv, weights=[len(f) for f in folds])); out["final"] = w
    else:
        rd, Gd = D.gains("dev")
        dev_train_w = fast_ndcg(D.mask(combine(D.Z, w, rd), rd), Gd)
        print("dev bm25", round(fast_ndcg(D.mask(D.Z["bm25"][rd].copy(), rd), Gd), 2), "dev with train-fit weights", round(dev_train_w, 2))
        # does adding dev queries (graded labels, like test) to the fit help on held-out dev queries?
        rng = np.random.RandomState(0); perm = rng.permutation(len(rd)); halves = [perm[: len(rd) // 2], perm[len(rd) // 2:]]
        res_t, res_p = [], []
        for i in (0, 1):
            fit_d, held = halves[i], halves[1 - i]
            rows = np.concatenate([r, rd[fit_d]]); Gp = np.concatenate([G, Gd[fit_d]])
            parts = [(np.arange(len(r)), 0.5), (np.arange(len(r), len(rows)), 0.5)]
            wp, _ = ascend(D, rows, Gp, names, init=w, rounds=2, parts=parts)
            res_t.append(fast_ndcg(D.mask(combine(D.Z, w, rd[held]), rd[held]), Gd[held]))
            res_p.append(fast_ndcg(D.mask(combine(D.Z, wp, rd[held]), rd[held]), Gd[held]))
        print("held-out dev halves: train-fit", np.round(res_t, 2), "train+dev-half fit", np.round(res_p, 2), flush=True)
        out["dev_train_fit"] = dev_train_w; out["dev_heldout_train_fit"] = float(np.mean(res_t)); out["dev_heldout_pooled_fit"] = float(np.mean(res_p))
        rows = np.concatenate([r, rd]); Gp = np.concatenate([G, Gd])
        parts = [(np.arange(len(r)), 0.5), (np.arange(len(r), len(rows)), 0.5)]
        wp, bp = ascend(D, rows, Gp, names, init=w, rounds=2, parts=parts)
        print("pooled fit", round(bp, 2), {k: v for k, v in wp.items() if v})
        out["pooled_fit"] = wp
        out["final"] = wp if np.mean(res_p) > np.mean(res_t) + 0.2 else w
        out["final_is"] = "pooled" if out["final"] is wp else "train"
    json.dump(out["final"], open(HERE/"cache"/f"{name}_tierA_w.json", "w"))
    json.dump(out, open(HERE/"cache"/f"{name}_fuse_log.json", "w"), indent=1)
