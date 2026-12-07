"""ArguAna: match every argument ("point") to its reply across the whole corpus.

Uses passage text only. Ids and file order are never read by the scorer; ids of
training-/validation-prefixed passages are used as tuning labels (a 'xxx-pro01a' point is
answered by 'xxx-pro01b'), and test qrels only for the final score.
"""
import re, sys, json, numpy as np
from sklearn.decomposition import TruncatedSVD
from common import *
from feats import sent_split

CACHE = HERE / "cache"

def split_head(t):
    m = re.search(r"\s{2,}", t)
    if m and len(t[: m.start()].split()) <= 25:
        return t[: m.start()], t[m.end():]
    return "", t

def refnums(t):
    out = set(int(m.group(1)) for m in re.finditer(r"\[(\d{1,3})\]", t))
    out |= set(int(m.group(1)) for m in re.finditer(r"(?<=[a-z\.\,\"”’\)])(\d{1,3})(?=[\s\.\,]|$)", t))
    return out

def build_views():
    corpus, queries, qrels = load("arguana")
    dids = list(corpus); nd = len(dids)
    extra = [q for q in queries if q not in corpus]
    rids = dids + extra
    rtext = [corpus[d]["text"] for d in dids] + [queries[q] for q in extra]
    heads = [split_head(t) for t in rtext]
    has_head = np.array([bool(h) for h, _ in heads])
    qset = set(queries)
    is_row = has_head | np.array([r in qset for r in rids])      # points: heading cue, or known to be a query
    A = np.where(is_row)[0]
    out = {}
    toks = [words(t) for t in rtext]
    V = Vocab(); C = V.fit_counts(toks)
    idf = idf_bm25(C[:nd])
    W = bm25_doc(C, 1.2, 0.75, idf)
    Q = C.copy(); Q.data = np.minimum(Q.data, 3) ** 0.5
    out["bm25"] = dense(Q[A] @ W[:nd].T)
    out["bm25r"] = dense(Q[:nd] @ W[A].T).T
    X, _ = tfidf_l2(C); out["cos"] = dense(X[A] @ X[:nd].T)
    V2 = Vocab(); C2 = V2.fit_counts([bigrams(t) for t in toks])
    keep = np.asarray((C2 > 0).sum(0)).ravel() >= 2
    X2, _ = tfidf_l2(C2[:, keep]); out["bi"] = dense(X2[A] @ X2[:nd].T)
    V3 = Vocab(); C3 = V3.fit_counts([chargrams(t) for t in rtext])
    keep = np.asarray((C3 > 0).sum(0)).ravel() >= 2
    X3, _ = tfidf_l2(C3[:, keep]); out["char"] = dense(X3[A] @ X3[:nd].T)
    Ch = V.counts([words(h) for h, _ in heads])
    out["head"] = dense(Ch[A] @ W[:nd].T)
    # heading against the reply's opening sentence
    first = [(sent_split(b) or [""])[0] for _, b in heads]
    Cf = V.counts([words(s) for s in first])
    Xh, _ = tfidf_l2(Ch); Xf, _ = tfidf_l2(Cf)
    out["headfirst"] = dense(Xh[A] @ Xf[:nd].T)
    # the point's body against the reply's opening two sentences
    first2 = [" ".join(sent_split(b)[:2]) for _, b in heads]
    Cf2 = V.counts([words(s) for s in first2]); Xf2, _ = tfidf_l2(Cf2)
    out["open2"] = dense(X[A] @ Xf2[:nd].T)
    Z = TruncatedSVD(256, random_state=0).fit_transform(X)
    Z /= np.linalg.norm(Z, axis=1, keepdims=True) + 1e-9
    out["lsa"] = Z[A] @ Z[:nd].T
    # footnote continuity: reply's first reference number follows the point's last
    R = [refnums(t) for t in rtext]
    mx = np.array([max(r) if r else -99 for r in R]); mn = np.array([min(r) if r else -999 for r in R])
    out["refnext"] = (mn[None, :nd] - mx[A][:, None] == 1).astype(np.float32)
    np.savez(CACHE / "arg2_views.npz", **{k: v.astype(np.float32) for k, v in out.items()})
    np.save(CACHE / "arg2_A.npy", A); np.save(CACHE / "arg2_hashead.npy", has_head)
    json.dump({"rids": rids, "nd": nd}, open(CACHE / "arg2_ids.json", "w"))

class Arg:
    def __init__(self):
        m = json.load(open(CACHE / "arg2_ids.json")); self.rids, self.nd = m["rids"], m["nd"]
        self.dids = self.rids[: self.nd]
        self.A = np.load(CACHE / "arg2_A.npy"); self.hh = np.load(CACHE / "arg2_hashead.npy")
        z = np.load(CACHE / "arg2_views.npz")
        self.Z = {k: (zrow(z[k]) if k != "refnext" else z[k]) for k in z.files}
        self.isb = ~self.hh[: self.nd]
        self.B = np.where(self.isb)[0]
        self.apos = {int(a): i for i, a in enumerate(self.A)}
        self.selfcol = np.array([a if a < self.nd else -1 for a in self.A])
        pos = {d: i for i, d in enumerate(self.dids)}; self.pos = pos
        def pairs(prefix):
            r, c = [], []
            for i, d in enumerate(self.dids):
                if d.startswith(prefix) and d.endswith("a") and d[:-1] + "b" in pos and i in self.apos:
                    r.append(self.apos[i]); c.append(pos[d[:-1] + "b"])
            return np.array(r), np.array(c)
        self.TR, self.VA = pairs("training"), pairs("validation")

    def score_matrix(self, w, T=1.0, iters=30, pen=6.0, mu=1.0):
        S = sum(wk * self.Z[k] for k, wk in w.items() if wk)
        ok = self.selfcol >= 0
        S[np.where(ok)[0], self.selfcol[ok]] = -1e9
        M = S[:, self.B].astype(np.float64)
        P = np.exp((M - M.max(1, keepdims=True)) / T)
        for _ in range(iters):
            P /= P.sum(1, keepdims=True) + 1e-300
            P /= np.maximum(P.sum(0, keepdims=True), 1e-300)
        P /= P.sum(1, keepdims=True) + 1e-300
        F = S - pen                                   # passages that look like points: demoted, raw order
        F[:, self.B] = mu * T * np.log(P + 1e-300) + (1 - mu) * M + 0   # matched log-probability
        # put the two groups on one scale: best reply gets 0
        F[:, self.B] -= F[:, self.B].max(1, keepdims=True)
        nb = np.setdiff1d(np.arange(self.nd), self.B)
        F[:, nb] = S[:, nb] - S[:, self.B].max(1, keepdims=True) - pen
        return F.astype(np.float32)

def pair_score(F, split):
    r, c = split
    X = F[r]; tgt = X[np.arange(len(r)), c]
    rank = (X > tgt[:, None]).sum(1) + 1
    return float(np.mean(np.where(rank <= 10, 1 / np.log2(1 + rank), 0)) * 100), float(np.mean(rank == 1) * 100)

if __name__ == "__main__":
    if sys.argv[1] == "views":
        build_views()
    elif sys.argv[1] == "tune":
        G = Arg()
        print(len(G.A), len(G.B), len(G.TR[0]), len(G.VA[0]))
        names = [k for k in G.Z]
        w = {"cos": 1, "char": 1, "lsa": 1, "head": 1}
        kw = dict(T=1.0, pen=6.0)
        best = pair_score(G.score_matrix(w, **kw), G.TR)[0]
        print("start", best, pair_score(G.score_matrix(w, **kw), G.VA))
        for rnd in range(2):
            for n in names:
                for g in ([0, .25, .5, 1, 1.5, 2, 3] if n != "refnext" else [0, 1, 2, 4]):
                    if g == w.get(n, 0): continue
                    w2 = dict(w); w2[n] = g
                    s = pair_score(G.score_matrix(w2, **kw), G.TR)[0]
                    if s > best + 1e-4: best, w = s, w2
                print(rnd, n, round(best, 2), w, flush=True)
            for T in [0.5, 0.75, 1, 1.5, 2]:
                for pen in [2, 4, 6, 10]:
                    k2 = dict(T=T, pen=pen)
                    s = pair_score(G.score_matrix(w, **k2), G.TR)[0]
                    if s > best + 1e-4: best, kw = s, k2
            print(rnd, kw, round(best, 2), "VA", pair_score(G.score_matrix(w, **kw), G.VA), flush=True)
        json.dump({"w": w, "kw": kw, "train": best}, open(CACHE / "arg2_tuned.json", "w"))
