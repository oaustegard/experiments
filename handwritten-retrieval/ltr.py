"""SciFact and NFCorpus: lexical features + LambdaMART, with and without label transfer.

Arms
  lexical    features computed from query and document text only. The training
             split's qrels are used to fit the ranker's weights, never as features.
  transfer   adds features that carry the training split's labels to new queries:
             each document is expanded with the text of training queries judged
             relevant to it; a query-kNN vote over training queries; a citation
             prior. Training-query features are cross-fitted (5 folds), so no
             query ever sees its own label.

Ranker fit on the train split; early stopping on dev (NFCorpus) or on a 20%
hold-out of train (SciFact, which has no dev split). Test qrels are read only
by the evaluator.
"""
from __future__ import annotations

import argparse
import collections
import re
import sys
import time
from pathlib import Path

import lightgbm as lgb
import numpy as np
import scipy.sparse as sp
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import (BM25, bio_tokenize, Vocab, count_matrix, load, ndcg10, pad, paired_bootstrap,  # noqa: E402
                    run_from_scores, save_json, tokenize, HERE)

NCAND = 200


def sentences(t):
    parts = re.split(r"(?<=[.?!])\s+(?=[A-Z(\[0-9])", t)
    return [p for p in parts if len(p.split()) >= 3] or [t]


class Lexical:
    """Query-independent corpus structures, built once."""

    def __init__(self, corpus, tok=tokenize):
        self.corpus = corpus
        self.tok = tok
        self.N = len(corpus)
        titles = [d["title"] for d in corpus]
        bodies = [d["text"] for d in corpus]
        full = [t + ". " + b for t, b in zip(titles, bodies)]
        self.v = Vocab()
        self.D = count_matrix([self.tok(t) for t in full], self.v)
        self.T = pad(count_matrix([self.tok(t) for t in titles], self.v), len(self.v.idx))
        self.B = pad(count_matrix([self.tok(t) for t in bodies], self.v), len(self.v.idx))
        V = len(self.v.idx)
        self.D, self.T, self.B = pad(self.D, V), pad(self.T, V), pad(self.B, V)
        self.bm = {"bm25": BM25(self.D, 1.2, 0.75), "bm25_k09b04": BM25(self.D, 0.9, 0.4),
                   "bm25_k2b9": BM25(self.D, 2.0, 0.9), "bm25_title": BM25(self.T, 1.2, 0.75),
                   "bm25_body": BM25(self.B, 1.2, 0.75)}
        # sentence index
        sents, owner = [], []
        for i, b in enumerate(bodies):
            for s in sentences(b):
                sents.append(s)
                owner.append(i)
        self.owner = np.array(owner)
        S = pad(count_matrix([self.tok(s) for s in sents], self.v, grow=False), V)
        self.sent_bm = BM25(S, 1.2, 0.75)
        # tf-idf, char, lsa
        self.tf = TfidfVectorizer(tokenizer=self.tok, lowercase=False, token_pattern=None,
                                  sublinear_tf=True).fit(full)
        self.X = self.tf.transform(full)
        self.tfc = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True,
                                   min_df=2).fit(full)
        self.Xc = self.tfc.transform(full)
        self.svd = TruncatedSVD(200, random_state=0).fit(self.X)
        self.Z = normalize(self.svd.transform(self.X))
        # language model stats
        self.dl = np.asarray(self.D.sum(1)).ravel()
        cf = np.asarray(self.D.sum(0)).ravel()
        self.pc = (cf + 0.5) / (cf.sum() + 0.5 * V)
        df = np.asarray((self.D > 0).sum(0)).ravel()
        self.idf = np.log((self.N + 1) / (df + 1))
        self.Db = (self.D > 0).astype(np.float32).tocsr()

    def features(self, qtexts):
        """Dense (nq, N) matrices, one per feature."""
        V = len(self.v.idx)
        Q = pad(count_matrix([self.tok(t) for t in qtexts], self.v, grow=False), V)
        Qb = Q.copy()
        Qb.data[:] = 1
        F = {}
        for k, bm in self.bm.items():
            F[k] = bm.score(Q)
        # sentence max / top2 mean
        Ss = self.sent_bm.score(Q)  # (nq, nsent)
        mx = np.full((Q.shape[0], self.N), 0.0)
        second = np.full((Q.shape[0], self.N), 0.0)
        order = np.argsort(-Ss, axis=1)
        for qi in range(Q.shape[0]):
            seen = np.zeros(self.N, int)
            for s in order[qi, :2000]:
                d = self.owner[s]
                if seen[d] == 0:
                    mx[qi, d] = Ss[qi, s]
                elif seen[d] == 1:
                    second[qi, d] = Ss[qi, s]
                seen[d] += 1
        F["sent_max"] = mx
        F["sent_top2"] = (mx + second) / 2
        Xq = self.tf.transform(qtexts)
        F["tfidf"] = (Xq @ self.X.T).toarray()
        F["char"] = (self.tfc.transform(qtexts) @ self.Xc.T).toarray()
        Zq = normalize(self.svd.transform(Xq))
        F["lsa"] = Zq @ self.Z.T
        # Dirichlet query likelihood
        for mu in (300, 2000):
            logp = np.zeros((Q.shape[0], self.N))
            Qc = Q.tocoo()
            Dc = self.D.tocsc()
            for qi, t, c in zip(Qc.row, Qc.col, Qc.data):
                tf = Dc[:, t].toarray().ravel()
                logp[qi] += c * np.log((tf + mu * self.pc[t]) / (self.dl + mu))
            F[f"ql_mu{mu}"] = logp
        # idf-weighted coverage of query terms
        qi_w = Qb.multiply(self.idf[None, :]).tocsr()
        cover = (qi_w @ self.Db.T).toarray()
        F["coverage"] = cover / (np.asarray(qi_w.sum(1)) + 1e-9)
        F["n_matched"] = (Qb @ self.Db.T).toarray()
        # adjacent query-term pair (bigram) presence in doc, approximated by co-presence of
        # adjacent query terms
        F["pair_cover"] = self._pair_cover(qtexts)
        # pseudo-relevance: cosine to centroid of top-5 BM25 docs (cluster hypothesis)
        top = np.argsort(-F["bm25"], 1)[:, :5]
        cen = normalize(np.stack([self.Z[t].mean(0) for t in top]))
        F["prf_lsa"] = cen @ self.Z.T
        F["qlen"] = np.tile(np.asarray(Qb.sum(1)), (1, self.N))
        return F

    def _pair_cover(self, qtexts):
        out = np.zeros((len(qtexts), self.N))
        Dc = self.Db.tocsc()
        for qi, t in enumerate(qtexts):
            toks = [self.v.idx.get(w) for w in self.tok(t)]
            pairs = [(a, b) for a, b in zip(toks, toks[1:]) if a is not None and b is not None]
            if not pairs:
                continue
            acc = np.zeros(self.N)
            for a, b in pairs:
                acc += Dc[:, a].toarray().ravel() * Dc[:, b].toarray().ravel()
            out[qi] = acc / len(pairs)
        return out


class MedlineVectors:
    """Query-document features from PubMed term vectors (see medline_vectors.py)."""

    def __init__(self, lex: Lexical, kind: str, path=None):
        from common import DATA
        z = np.load(path or DATA / "medline" / "vectors.npz")
        mv = {t: i for i, t in enumerate(z["vocab"].tolist())}
        V = len(lex.v.idx)
        vec = z[kind]
        vec = vec / (np.linalg.norm(vec, axis=1, keepdims=True) + 1e-9)
        E = np.zeros((V, vec.shape[1]), np.float32)
        self.has = np.zeros(V, bool)
        for t, i in lex.v.idx.items():
            j = mv.get(t)
            if j is not None:
                E[i] = vec[j]
                self.has[i] = True
        self.E = E
        self.lex = lex
        # idf-weighted mean of term vectors per document
        W = lex.D.copy().astype(np.float32)
        W.data = 1 + np.log(W.data)
        W = W.multiply(lex.idf[None, :]).tocsr()
        Dv = W @ E
        self.Dv = Dv / (np.linalg.norm(Dv, axis=1, keepdims=True) + 1e-9)
        self.kind = kind

    def features(self, qtexts, k_nn=10, tau=0.5):
        lex, E = self.lex, self.E
        V = len(lex.v.idx)
        Q = pad(count_matrix([lex.tok(t) for t in qtexts], lex.v, grow=False), V)
        Qb = Q.copy()
        Qb.data[:] = 1
        Qw = Qb.multiply(lex.idf[None, :]).tocsr()
        qv = np.asarray(Qw @ E)
        qv = qv / (np.linalg.norm(qv, axis=1, keepdims=True) + 1e-9)
        F = {f"{self.kind}_cos": qv @ self.Dv.T}
        # query expansion: each query term adds its k nearest corpus terms above tau
        qterms = np.unique(Qb.indices)
        qterms = qterms[self.has[qterms]]
        sims = E[qterms] @ E.T  # (nq_terms, V)
        sims[:, ~self.has] = 0
        sims[np.arange(len(qterms)), qterms] = 0
        top = np.argpartition(-sims, k_nn, axis=1)[:, :k_nn]
        tv = np.take_along_axis(sims, top, 1)
        tv[tv < tau] = 0
        nb = {t: (top[r], tv[r]) for r, t in enumerate(qterms)}
        rows, cols, vals = [], [], []
        soft = np.zeros((len(qtexts), lex.N))
        Db = lex.Db.tocsr()
        for qi in range(Qb.shape[0]):
            for t in Qb.indices[Qb.indptr[qi]:Qb.indptr[qi + 1]]:
                if t not in nb:
                    continue
                cs, ws = nb[t]
                m = ws > 0
                rows.extend([qi] * int(m.sum()))
                cols.extend(cs[m].tolist())
                vals.extend(ws[m].tolist())
                # soft match: best similarity of any document term to t, idf-weighted
                srow = np.where(sims[np.searchsorted(qterms, t)] >= tau, sims[np.searchsorted(qterms, t)], 0)
                srow[t] = 1.0
                best = Db.multiply(srow[None, :]).max(1).toarray().ravel()
                soft[qi] += lex.idf[t] * best
        Qx = sp.csr_matrix((np.array(vals, np.float32), (rows, cols)), shape=(len(qtexts), V))
        bm = lex.bm["bm25"]
        F[f"{self.kind}_qexp"] = np.asarray(((Qb + 0.5 * Qx) @ bm.W.T).todense())
        F[f"{self.kind}_qexp_only"] = np.asarray((Qx @ bm.W.T).todense())
        F[f"{self.kind}_soft"] = soft / (np.asarray(Qw.sum(1)) + 1e-9)
        return F


def transfer_features(corpus, queries, train_rel, qtexts):
    """Label-transfer features from (train query text, judged docs) pairs."""
    di = {d["_id"]: i for i, d in enumerate(corpus)}
    N = len(corpus)
    full = [d["title"] + ". " + d["text"] for d in corpus]
    ex = collections.defaultdict(list)
    trq = list(train_rel)
    R = np.zeros((len(trq), N), np.float32)
    for a, q in enumerate(trq):
        for d, g in train_rel[q].items():
            if d in di and g > 0:
                ex[di[d]].append(queries[q])
                R[a, di[d]] = g
    F = {}
    v = Vocab()
    D3 = count_matrix([tokenize(t + " " + " ".join(ex[i])) for i, t in enumerate(full)], v)
    F["x_expdoc"] = BM25(D3, 1.2, 0.75).score(count_matrix([tokenize(t) for t in qtexts], v, grow=False))
    v2 = Vocab()
    E = count_matrix([tokenize(" ".join(ex[i])) for i in range(N)], v2)
    F["x_expfield"] = BM25(E, 1.2, 0.3).score(count_matrix([tokenize(t) for t in qtexts], v2, grow=False))
    tf = TfidfVectorizer(tokenizer=tokenize, lowercase=False, token_pattern=None, sublinear_tf=True)
    tf.fit([queries[q] for q in trq] + full)
    Sim = (tf.transform(qtexts) @ tf.transform([queries[q] for q in trq]).T).toarray()
    W = Sim ** 4
    idx = np.argsort(-W, 1)[:, 50:]
    np.put_along_axis(W, idx, 0, 1)
    F["x_knn"] = W @ R
    F["x_prior"] = np.tile(np.log1p((R > 0).sum(0)), (len(qtexts), 1))
    return F


def zrow(S):
    return (S - S.mean(1, keepdims=True)) / (S.std(1, keepdims=True) + 1e-9)


def assemble(F, cand, names):
    """Per-candidate feature rows: raw value and within-query z-score for each feature."""
    rows = []
    for k in names:
        S = F[k]
        Z = zrow(S)
        rows.append(np.take_along_axis(S, cand, 1).reshape(-1))
        rows.append(np.take_along_axis(Z, cand, 1).reshape(-1))
    return np.stack(rows, 1).astype(np.float32)


def candidates(F, k=NCAND):
    S = zrow(F["bm25"]) + zrow(F["tfidf"]) + 0.5 * zrow(F["lsa"])
    if "x_expdoc" in F:
        S = S + zrow(F["x_expdoc"])
    c = np.argpartition(-S, k, axis=1)[:, :k]
    o = np.argsort(-np.take_along_axis(S, c, 1), axis=1)
    return np.take_along_axis(c, o, 1)


def labels(cand, qids, qrels, dids):
    y = np.zeros(cand.shape, np.float32)
    for r, q in enumerate(qids):
        rel = qrels[q]
        y[r] = [rel.get(dids[j], 0) for j in cand[r]]
    return y.reshape(-1)


def build(name, arm, lex, corpus, queries, qrels, qids, train_rel_for_transfer, folds=None):
    F = lex.features([queries[q] for q in qids])
    if arm == "transfer":
        if folds is None:
            F.update(transfer_features(corpus, queries, train_rel_for_transfer, [queries[q] for q in qids]))
        else:  # cross-fit: each fold's transfer features come from the other folds
            parts = {}
            for f in folds:
                fq = [qids[i] for i in f]
                fs = set(fq)
                rel = {q: r for q, r in train_rel_for_transfer.items() if q not in fs}
                Tf = transfer_features(corpus, queries, rel, [queries[q] for q in fq])
                for k, S in Tf.items():
                    parts.setdefault(k, np.zeros((len(qids), S.shape[1])))[f] = S
            F.update(parts)
    return F


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset", choices=["scifact", "nfcorpus"])
    ap.add_argument("--arm", choices=["lexical", "transfer"], default="lexical")
    ap.add_argument("--tok", choices=["plain", "bio"], default="bio")
    ap.add_argument("--medline", nargs="*", default=[], choices=["mesh", "lsa"],
                    help="add PubMed term-vector features of these kinds")
    ap.add_argument("--leaky", action="store_true",
                    help="reproduce the leaky setup: a document-length feature and a random "
                         "(not sibling-grouped) early-stopping split")
    ap.add_argument("--seeds", type=int, default=1,
                    help="train this many LightGBM seeds; score their averaged prediction and report each")
    args = ap.parse_args()
    t0 = time.time()
    corpus, queries, qrels = load(args.dataset)
    dids = [d["_id"] for d in corpus]
    lex = Lexical(corpus, bio_tokenize if args.tok == "bio" else tokenize)
    print(f"[{args.dataset}] corpus structures {time.time() - t0:.0f}s", file=sys.stderr)
    rng = np.random.default_rng(0)
    train = list(qrels["train"])
    if "dev" in qrels:
        fit_q, stop_q = train, list(qrels["dev"])
    elif args.leaky:
        perm = rng.permutation(len(train))
        cut = int(0.8 * len(train))
        fit_q, stop_q = [train[i] for i in perm[:cut]], [train[i] for i in perm[cut:]]
    else:
        # group claims that share a judged document (SciFact's negated siblings) so a
        # sibling never sits on the other side of the early-stopping split
        parent = {q: q for q in train}

        def find(x):
            while parent[x] != x:
                parent[x] = parent[parent[x]]
                x = parent[x]
            return x
        by_doc = collections.defaultdict(list)
        for q in train:
            for d in qrels["train"][q]:
                by_doc[d].append(q)
        for qs in by_doc.values():
            for q in qs[1:]:
                parent[find(q)] = find(qs[0])
        groups = sorted({find(q) for q in train})
        gperm = rng.permutation(len(groups))
        stop_groups = {groups[i] for i in gperm[: int(0.2 * len(groups))]}
        fit_q = [q for q in train if find(q) not in stop_groups]
        stop_q = [q for q in train if find(q) in stop_groups]
    test_q = list(qrels["test"])
    all_train_rel = {**qrels["train"], **qrels.get("dev", {})}
    fit_rel = {q: all_train_rel[q] for q in fit_q}
    folds = np.array_split(rng.permutation(len(fit_q)), 5)

    if args.medline:
        mvs = [MedlineVectors(lex, k) for k in args.medline]
        _base_feat = lex.features

        def with_medline(qtexts):
            F = _base_feat(qtexts)
            for mv in mvs:
                F.update(mv.features(qtexts))
            return F
        lex.features = with_medline
    if args.leaky:
        _feat = lex.features

        def with_doclen(qtexts):
            F = _feat(qtexts)
            F["doclen"] = np.tile(np.log1p(lex.dl), (len(qtexts), 1))
            return F
        lex.features = with_doclen
    Ffit = build(args.dataset, args.arm, lex, corpus, queries, qrels, fit_q, fit_rel, folds)
    Fstop = build(args.dataset, args.arm, lex, corpus, queries, qrels, stop_q, fit_rel)
    Ftest = build(args.dataset, args.arm, lex, corpus, queries, qrels, test_q, all_train_rel)
    names = sorted(Ffit)
    print(f"[{args.dataset}] features {time.time() - t0:.0f}s: {names}", file=sys.stderr)

    out = {}
    for split, F, qs in (("stop", Fstop, stop_q), ("test", Ftest, test_q)):
        for k in ("bm25", "x_expdoc"):
            if k in F:
                out[f"{split}_{k}"] = ndcg10(run_from_scores(F[k], qs, dids, k=1000),
                                             {q: all_train_rel.get(q) or qrels["test"][q] for q in qs})
    # linear fusion (no trees): z(bm25) + w * z(char), w picked on the fit split
    fit_rel_all = {q: all_train_rel[q] for q in fit_q}
    best_w = max((0.0, 0.25, 0.5, 1.0), key=lambda w: ndcg10(
        run_from_scores(zrow(Ffit["bm25"]) + w * zrow(Ffit["char"]), fit_q, dids, k=1000), fit_rel_all))
    m_fuse, pq_fuse = ndcg10(run_from_scores(zrow(Ftest["bm25"]) + best_w * zrow(Ftest["char"]), test_q,
                                             dids, k=1000), qrels["test"], per_query=True)
    out.update(test_fusion=m_fuse, fusion_char_weight=best_w)
    cf, cs, ct = candidates(Ffit), candidates(Fstop), candidates(Ftest)
    Xf, Xs, Xt = assemble(Ffit, cf, names), assemble(Fstop, cs, names), assemble(Ftest, ct, names)
    yf = labels(cf, fit_q, all_train_rel, dids)
    ys = labels(cs, stop_q, all_train_rel, dids)
    fnames = [f"{k}{s}" for k in names for s in ("", "_z")]
    dtr = lgb.Dataset(Xf, yf, group=[NCAND] * len(fit_q), feature_name=fnames)
    dva = lgb.Dataset(Xs, ys, group=[NCAND] * len(stop_q), reference=dtr)
    params = dict(objective="lambdarank", metric="ndcg", eval_at=[10], learning_rate=0.03,
                  num_leaves=15, min_data_in_leaf=50, feature_fraction=0.7, bagging_fraction=0.8,
                  bagging_freq=1, lambdarank_truncation_level=30, verbose=-1, seed=0,
                  num_threads=4)
    preds, seed_runs = [], []
    for seed in range(args.seeds):
        model = lgb.train({**params, "seed": seed}, dtr, 3000, valid_sets=[dva],
                          callbacks=[lgb.early_stopping(150, verbose=False)])
        p = model.predict(Xt, num_iteration=model.best_iteration).reshape(len(test_q), NCAND)
        p = (p - p.mean(1, keepdims=True)) / (p.std(1, keepdims=True) + 1e-9)
        Si = np.full((len(test_q), len(dids)), -1e9)
        np.put_along_axis(Si, ct, p, 1)
        seed_runs.append({"seed": seed, "best_iter": model.best_iteration,
                          "stop_ndcg": model.best_score["valid_0"]["ndcg@10"] * 100,
                          "test": ndcg10(run_from_scores(Si, test_q, dids, k=1000), qrels["test"])})
        preds.append(p)
    pred = np.mean(preds, 0)
    S = np.full((len(test_q), len(dids)), -1e9)
    np.put_along_axis(S, ct, pred, 1)
    m, pq = ndcg10(run_from_scores(S, test_q, dids, k=1000), qrels["test"], per_query=True)
    _, pq_bm = ndcg10(run_from_scores(Ftest["bm25"], test_q, dids, k=1000), qrels["test"], per_query=True)
    out.update(test_ltr=m, best_iter=model.best_iteration,
               stop_ndcg=model.best_score["valid_0"]["ndcg@10"] * 100, seed_runs=seed_runs,
               delta_vs_bm25=paired_bootstrap(pq, pq_bm),
               importance=dict(sorted(zip(fnames, model.feature_importance("gain").round(1).tolist()),
                                      key=lambda x: -x[1])[:15]),
               seconds=round(time.time() - t0))
    print({k: v for k, v in out.items() if k not in ("importance", "seed_runs")})
    for r in seed_runs:
        print("  ", r)
    save_json({"per_query": pq, "per_query_fusion": pq_fuse, "per_query_bm25": pq_bm, **out},
              HERE / "results" / f"{args.dataset}_{args.arm}{'_' + args.tok if args.tok != 'bio' else ''}{'_leaky' if args.leaky else ''}{''.join('_' + k for k in args.medline)}{f'_s{args.seeds}' if args.seeds > 1 else ''}.json")


if __name__ == "__main__":
    main()
