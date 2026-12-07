"""ArguAna, supervised arm: LambdaMART over matching features.

Labels come from ArguAna's original training split: a passage
`training-...-pro01a` is paired with its reply `training-...-pro01b`. The
validation split is used for early stopping. No test id is read anywhere except
by the evaluator. All features are computed from passage text over the whole
corpus (transductive, like the unsupervised arm).
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import lightgbm as lgb
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from arguana import ArguAna, unit_scale, build_views  # noqa: E402
from common import save_json, HERE, paired_bootstrap  # noqa: E402

K = 50


def original_split_pairs(E, prefix):
    di = {d: i for i, d in enumerate(E.dids)}
    out = []
    for d in E.dids:
        if d.startswith(prefix) and d.endswith("a") and d[:-1] + "b" in di:
            out.append((di[d], di[d[:-1] + "b"]))
    return out


def features(E, V, M, L, rows):
    """rows: corpus indices of query passages. Returns cand (n,K), X (n*K, f), names."""
    N = E.N
    Lm = np.where(E.mask, -1e9, L)
    Mm = np.where(E.mask, -1e9, M)
    pen = np.log(1 - 0.999 * E.P)
    S = Lm + 6 * pen[None, :]
    cand = np.argpartition(-S[rows], K, axis=1)[:, :K]
    # sort candidates by S
    o = np.argsort(-np.take_along_axis(S[rows], cand, 1), axis=1)
    cand = np.take_along_axis(cand, o, 1)

    ispoint = E.P >= 0.5
    Mp = np.where(ispoint[None, :], Mm, -1e9)  # similarity to points only
    # per column j: best and second-best point similarity (for "fits another argument better")
    MpT = np.where(ispoint[:, None], Mm, -1e9)
    top2_idx = np.argpartition(-MpT, 2, axis=0)[:2]
    top2_val = np.take_along_axis(MpT, top2_idx, 0)
    so = np.argsort(-top2_val, axis=0)
    top2_idx = np.take_along_axis(top2_idx, so, 0)
    top2_val = np.take_along_axis(top2_val, so, 0)
    # reply-only similarity, for "the replies near me"
    Mr = np.where(~ispoint[None, :], Mm, -1e9)

    # column ranks (rank of row i within column j, among points), computed on demand
    names, cols = [], []

    def add(name, arr):
        names.append(name)
        cols.append(arr.reshape(-1).astype(np.float32))

    R = np.repeat(rows, K)
    C = cand.reshape(-1)
    for k, Sv in V.items():
        add(f"sim_{k}", Sv[R, C])
    add("M", M[R, C])
    add("L", L[R, C])
    add("S", S[R, C])
    add("rank_row", np.tile(np.arange(K), len(rows)))
    add("P_j", E.P[C])
    add("P_i", E.P[R])
    best_other = np.where(top2_idx[0][C] == R, top2_val[1][C], top2_val[0][C])
    add("best_other_point", best_other)
    add("margin_vs_other", M[R, C] - best_other)
    # rank of i among points in column j
    rk = np.empty(len(C), np.float32)
    for s in range(0, len(C), 4096):
        cc, rr = C[s:s + 4096], R[s:s + 4096]
        col = MpT[:, cc].T  # (b, N)
        rk[s:s + 4096] = (col > M[rr, cc][:, None]).sum(1)
    add("rank_col", rk)
    # stance proxies: similarity of candidate to the query's nearest points (its likely siblings)
    for m in (3, 6):
        nb = np.argpartition(-Mp[rows], m, axis=1)[:, :m]
        v = np.stack([M[nb[:, t][:, None].repeat(K, 1).reshape(-1), C] for t in range(m)], 1)
        add(f"sib{m}_mean", v.mean(1))
        add(f"sib{m}_max", v.max(1))
    # similarity of candidate to the query's nearest replies (replies on the query's side?)
    nbr = np.argpartition(-Mr[rows], 3, axis=1)[:, :3]
    v = np.stack([M[nbr[:, t][:, None].repeat(K, 1).reshape(-1), C] for t in range(3)], 1)
    add("nbreply3_mean", v.mean(1))
    lens = np.array([len(t.split()) for t in E.texts], np.float32)
    add("len_j", lens[C])
    add("len_i", lens[R])
    add("len_ratio", np.log(lens[C] / lens[R]))
    X = np.stack(cols, 1)
    return cand, X, names


def labels(cand, rows, partner):
    y = np.zeros(cand.shape, np.float32)
    for r, i in enumerate(rows):
        p = partner.get(i)
        if p is not None:
            y[r] = cand[r] == p
    return y.reshape(-1)


def main():
    E = ArguAna()
    V = build_views(E)
    M = sum(unit_scale(E, V[k]) for k in ("word", "charwb", "lsa")).astype(np.float32) / 3
    L = E.sinkhorn(M, t=0.25).astype(np.float32)
    tr = original_split_pairs(E, "training-")
    va = original_split_pairs(E, "validation-")
    partner = dict(tr + va)
    t0 = time.time()
    sets = {}
    for name, rows in (("train", np.array([a for a, _ in tr])), ("val", np.array([a for a, _ in va])),
                       ("test", E.qdoc)):
        cand, X, names = features(E, V, M, L, rows)
        sets[name] = (rows, cand, X)
    print(f"features {time.time() - t0:.0f}s, {len(names)} features", file=sys.stderr)
    ytr = labels(sets["train"][1], sets["train"][0], partner)
    yva = labels(sets["val"][1], sets["val"][0], partner)
    print(f"partner in top-{K}: train {ytr.sum() / len(tr):.3f}  val {yva.sum() / len(va):.3f}")
    dtr = lgb.Dataset(sets["train"][2], ytr, group=[K] * len(tr), feature_name=names)
    dva = lgb.Dataset(sets["val"][2], yva, group=[K] * len(va), reference=dtr)
    params = dict(objective="lambdarank", metric="ndcg", eval_at=[10], learning_rate=0.03,
                  num_leaves=15, min_data_in_leaf=50, feature_fraction=0.8, bagging_fraction=0.8,
                  bagging_freq=1, lambdarank_truncation_level=20, verbose=-1, seed=0)
    model = lgb.train(params, dtr, 2000, valid_sets=[dva],
                      callbacks=[lgb.early_stopping(100, verbose=False)])
    print("best iter", model.best_iteration, "val ndcg", model.best_score["valid_0"]["ndcg@10"])
    rows, cand, X = sets["test"]
    pred = model.predict(X, num_iteration=model.best_iteration).reshape(len(rows), K)
    S = np.full((len(rows), E.N), -1e9, np.float32)
    for r in range(len(rows)):
        S[r, cand[r]] = pred[r]
    base = np.full((len(rows), E.N), -1e9, np.float32)
    Sb = (L + 6 * np.log(1 - 0.999 * E.P)[None, :])[E.qdoc]
    for r in range(len(rows)):
        base[r, cand[r]] = Sb[r, cand[r]]
    rb = E.evaluate(base, "unsupervised sinkhorn (top-50)")
    rl = E.evaluate(S, "LambdaMART rerank")
    # stage 2: score every passage's top-K with the ranker, symmetrise, and re-run the matching
    allrows = np.arange(E.N)
    cand_all, X_all, _ = features(E, V, M, L, allrows)
    p_all = model.predict(X_all, num_iteration=model.best_iteration).reshape(E.N, K)
    P2 = np.full((E.N, E.N), np.nan, np.float32)
    np.put_along_axis(P2, cand_all, p_all.astype(np.float32), 1)
    P2T = P2.T
    P2 = np.where(np.isnan(P2), P2T, np.where(np.isnan(P2T), P2, (P2 + P2T) / 2))
    lo = np.nanmin(P2)
    P2 = np.where(np.isnan(P2), lo - 1, P2)
    stage2 = {}
    for lam in (0.5, 1.0, 2.0):
        for t2 in (0.25, 0.5):
            M2 = (M + lam * (P2 - np.nanmean(p_all)) / np.nanstd(p_all)).astype(np.float32)
            L2 = E.sinkhorn(M2, t=t2)
            r2 = E.evaluate(E.scores(L2), f"stage2 lam={lam} t={t2}")
            stage2[f"lam{lam}_t{t2}"] = {k: v for k, v in r2.items() if k != "per_query"}
    imp = dict(zip(names, model.feature_importance("gain").round(1).tolist()))
    d = paired_bootstrap(rl["per_query"], rb["per_query"])
    print("delta vs unsupervised", d)
    save_json({"unsupervised": {k: v for k, v in rb.items() if k != "per_query"},
               "ltr": {k: v for k, v in rl.items() if k != "per_query"},
               "stage2": stage2, "delta_ci": d, "best_iter": model.best_iteration, "importance": imp},
              HERE / "results" / "arguana_ltr.json")
    return rl, rb


if __name__ == "__main__":
    main()
