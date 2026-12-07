"""SciFact / NFCorpus final scoring. Everything is fit on train (and NFCorpus dev); the test
qrels are read only by pytrec_eval at the end of each arm. Writes results/<name>.json."""
import sys, json, numpy as np
from common import *
from fuse import Data, fast_ndcg, combine, ascend
from ltr import *
from second import doc_spaces, apply as second_apply
CACHE = HERE / "cache"

def test_eval(D, S_rows, rows, split="test", k=100):
    qids = [D.qids[i] for i in rows]
    run = topk_run(D.mask(S_rows.copy(), rows), qids, D.dids, k)
    return ndcg10(D.qrels[split], run, per_query=True)

def cofeedback(D, F, k=10):
    """Label feature: the top-k label-free documents vote for the documents that training
    queries marked relevant together with them. A training query never uses its own labels."""
    import scipy.sparse as sp
    nq, nd = F.shape
    rows, cols = [], []
    for q, rel in D.qrels["train"].items():
        if q not in D.qpos: continue
        for d, g in rel.items():
            if d in D.dpos and g > 0: rows.append(D.qpos[q]); cols.append(D.dpos[d])
    R = sp.csr_matrix((np.ones(len(rows), np.float32), (rows, cols)), shape=(nq, nd))
    deg = np.asarray(R.sum(0)).ravel(); Rn = R @ sp.diags(1 / np.sqrt(np.maximum(deg, 1)))
    Fm = D.mask(F.copy(), np.arange(nq))
    top = np.argpartition(-Fm, k, axis=1)[:, :k]
    sc = np.take_along_axis(Fm, top, 1); wt = np.exp(sc - sc.max(1, keepdims=True)); wt /= wt.sum(1, keepdims=True)
    A = sp.csr_matrix((wt.ravel(), (np.repeat(np.arange(nq), k), top.ravel())), shape=(nq, nd), dtype=np.float32)
    B = np.asarray((A @ Rn.T).todense()); np.fill_diagonal(B, 0)
    return np.asarray(B @ Rn.toarray(), np.float32)

def main(name):
    D = Data(name)
    w = json.load(open(CACHE / f"{name}_tierA_w.json")); cfg2 = json.load(open(CACHE / f"{name}_second.json"))
    X, Zl = doc_spaces(name)
    allr = np.arange(len(D.qids))
    rt, Gt = D.gains("train"); rs = D.rows("test")
    has_dev = "dev" in D.qrels
    if has_dev: rd, Gd = D.gains("dev")
    out = {"fit_log": json.load(open(CACHE / f"{name}_fuse_log.json")), "second_log": json.load(open(CACHE / f"{name}_second_log.json")), "n_test_queries": int(len(rs)), "n_train_queries": int(len(rt)), "tierA_weights": {k: v for k, v in w.items() if v}, "second_pass": cfg2}
    per = {}
    def record(tag, S, extra=None):
        t, p = test_eval(D, S[rs], rs)
        e = {"test": round(t, 2), "train": round(fast_ndcg(D.mask(S[rt].copy(), rt), Gt), 2)}
        if has_dev: e["dev"] = round(fast_ndcg(D.mask(S[rd].copy(), rd), Gd), 2)
        e.update(extra or {}); out[tag] = e; per[tag] = p
        print(tag, e, flush=True)
    # --- label-free arms
    record("bm25", D.Z["bm25"])
    FA = combine(D.Z, w, allr)
    record("fusion", FA)
    F2 = second_apply(D.mask(FA.copy(), allr), X, Zl, cfg2)
    record("fusion_feedback", F2)
    # --- arms that learn from training relevance labels
    sims = query_sims(D)
    # (1) LambdaMART over the label-free views
    Fm = D.mask(F2.copy(), allr); K = 100
    _, feats = feature_list(D, w, None); feats.append(("second", Fm))
    cand = candidates(Fm, K)
    Xtr, ytr, gtr = make_table(D, rt, cand[rt], feats, Gt)
    if has_dev:
        Xd, yd, gd = make_table(D, rd, cand[rd], feats, Gd)
        m = fit(Xtr, ytr, gtr, 2000, Xd, yd, gd)
    else:
        m = fit(Xtr, ytr, gtr, 300)
    Xa, _, _ = make_table(D, allr, cand, feats)
    S = eval_rerank(rerank_scores(m, Xa, len(allr), K), cand, np.zeros((len(allr), len(D.dids)), np.float32))
    record("lambdamart_labelfree_features", S, {"rounds": int(m.best_iteration or 300)})
    # (2) label features: similarity to training queries x their relevant docs (leave-one-out)
    L = label_views(D, ("train",), sims)
    L["lab_cf"] = cofeedback(D, F2)
    # simple propagation: add the kNN label vote to the label-free score; lambda picked on dev or train(LOO)
    sel_r, sel_G = (rd, Gd) if has_dev else (rt, Gt)
    best = (-1, None)
    zcf = zrow(L["lab_cf"])
    for key in ("lab_sum_w1", "lab_sum_w3", "lab_sum_c3", "lab_max_w"):
        zl = zrow(L[key])
        for lam in (0.05, 0.1, 0.25, 0.5, 1, 2, 4, 8):
            for lam2 in (0, 0.25, 0.5, 1, 2, 4):
                s = fast_ndcg(D.mask(F2[sel_r] + lam * zl[sel_r] + lam2 * zcf[sel_r], sel_r), sel_G)
                if s > best[0]: best = (s, (key, lam, lam2))
    key, lam, lam2 = best[1]
    Sp = F2 + lam * zrow(L[key]) + lam2 * zcf
    record("fusion_plus_label_vote", Sp, {"label_view": key, "lambda": lam, "lambda_cofeedback": lam2, "selected_on": "dev" if has_dev else "train (leave-one-out)"})
    # (3) LambdaMART with label features
    Fc = D.mask(Sp.copy(), allr); cand = candidates(Fc, K)
    _, feats = feature_list(D, w, L); feats.append(("second", Fm)); feats.append(("vote", Fc))
    Xtr, ytr, gtr = make_table(D, rt, cand[rt], feats, Gt)
    if has_dev:
        Xd, yd, gd = make_table(D, rd, cand[rd], feats, Gd)
        m = fit(Xtr, ytr, gtr, 2000, Xd, yd, gd)
    else:
        m = fit(Xtr, ytr, gtr, 300)
    Xa, _, _ = make_table(D, allr, cand, feats)
    S = eval_rerank(rerank_scores(m, Xa, len(allr), K), cand, np.zeros((len(allr), len(D.dids)), np.float32))
    record("lambdamart_label_features", S, {"rounds": int(m.best_iteration or 300)})
    # --- twin analysis: does a test query closely resemble a training query?
    Sw = sims[0]
    twin = Sw[np.ix_(rs, rt)].max(1)                       # label-free: cosine to the nearest training query
    Gs = D.gains("test")[1]; train_rel = (Gt.sum(0) > 0)
    shares = (Gs[:, train_rel] > 0).any(1)                 # needs test qrels: analysis only
    qs = [D.qids[i] for i in rs]
    tw = {"threshold_cosine": 0.5, "median_nearest_train_cosine": round(float(np.median(twin)), 3)}
    t1, t2 = np.percentile(twin, [33.3, 66.7])
    for tag, mask in (("twin", twin >= 0.5), ("no_twin", twin < 0.5), ("shares_relevant_doc", shares), ("no_shared_relevant_doc", ~shares),
                      ("tercile_low", twin <= t1), ("tercile_mid", (twin > t1) & (twin <= t2)), ("tercile_high", twin > t2)):
        e = {"n": int(mask.sum())}
        for arm in per:
            e[arm] = round(float(np.mean([per[arm][q] for q, mm in zip(qs, mask) if mm])), 2) if mask.any() else None
        tw[tag] = e
    out["twin_split"] = tw
    print(json.dumps(tw, indent=1))
    save_json(f"{name}.json", out)
    json.dump({a: per[a] for a in per}, open(RESULTS / f"{name}_per_query.json", "w"))

if __name__ == "__main__":
    main(sys.argv[1])
