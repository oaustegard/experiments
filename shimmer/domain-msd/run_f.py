"""Arm F, step 2: fuse Shimmer C with stock SparseUp v2 (run_f_encode.py first). -> results/f.json

Same protocol as run_e.py: z-score each side over the union of the per-query top-100s, partner weight tuned on dev
from {0.25, 0.5, 1, 2}, scored once on test with paired bootstrap CIs. Fusions:
  C + SparseUp (raw text), C + SparseUp (alias-rewritten text)
  C + BM25 (raw, weight 0.5 = E1) + SparseUp (weight tuned on dev): does SparseUp add on top of the best existing hybrid?
Comparisons on test: vs C alone, vs E1 (C + raw BM25 at 0.5).
"""
import json
import numpy as np
from lib import *

texts, queries = load_fixture(); N = len(texts)
dev = [q for q in queries if q["split"] == "dev"]; test = [q for q in queries if q["split"] == "test"]
selT = [i for i, q in enumerate(queries) if q["split"] == "test"]; selD = [i for i, q in enumerate(queries) if q["split"] == "dev"]
sc = np.load(HERE / "cache_scores.npz")
S = {"C": sc["SC"], "bm25": sc["Sbm"], "stock": sc["S0"]}
nnz = {}
for v in ("raw", "alias"):
    z = np.load(HERE / f"cache_sparseup_{v}.npz"); S["su_" + v] = z["S"]
    nnz[v] = {"doc": r4(z["d_nnz"].mean()), "query": r4(z["q_nnz"].mean()), "encode_s": r4(float(z["seconds"]))}
LAM = [0.25, 0.5, 1.0, 2.0]
E1_LAM = 0.5


def zfuse_n(rows, weights, pool=100):
    """z over the union of each side's top-pool; weights per side."""
    cand = np.unique(np.concatenate([np.argsort(-r, kind="stable")[:pool] for r in rows]))
    f = sum(w * (r[cand] - r[cand].mean()) / (r[cand].std() + 1e-9) for r, w in zip(rows, weights))
    out = np.full(len(rows[0]), -np.inf); out[cand] = f
    return out


def fused(keys, weights, sel):
    return np.stack([zfuse_n([S[k][i].astype(np.float64) for k in keys], weights) for i in sel])


def pq(M, which):
    return per_query(M, test if which == "test" else dev, N)


base = {"C": pq(S["C"][selT], "test"), "stock": pq(S["stock"][selT], "test"),
        "E1": pq(fused(["C", "bm25"], [1, E1_LAM], selT), "test")}
# guard: E1 must reproduce results/e.json (0.8411)
e1 = base["E1"][:, 0].mean(); assert abs(e1 - 0.8411) < 1e-3, e1
out = {"sparseup_nnz": nnz, "alone": {}, "fusions": {}}
for v in ("su_raw", "su_alias"):
    p = pq(S[v][selT], "test")
    out["alone"][v] = {"dev_r10": r4(pq(S[v][selD], "dev")[:, 0].mean()), "test": summarize(p, test, base["stock"]),
                       "vs_C": summarize(p, test, base["C"])["all"]}
    print(v, "alone test r10 %.4f" % p[:, 0].mean(), flush=True)

specs = {f"C+{v}": (["C", v], lambda lam: [1, lam]) for v in ("su_raw", "su_alias")}
specs.update({f"C+bm25+{v}": (["C", "bm25", v], lambda lam: [1, E1_LAM, lam]) for v in ("su_raw", "su_alias")})
for name, (keys, wf) in specs.items():
    dv = {lam: pq(fused(keys, wf(lam), selD), "dev")[:, 0].mean() for lam in LAM}
    lam_best = max(dv, key=dv.get)
    rec = {"keys": keys, "dev_r10_by_lambda": {str(k): r4(x) for k, x in dv.items()}, "lambda_dev": lam_best, "test": {}}
    for lam in sorted({1.0, lam_best}):
        p = pq(fused(keys, wf(lam), selT), "test")
        rec["test"][str(lam)] = {"summary": summarize(p, test, base["C"]),
                                 "vs_E1": summarize(p, test, base["E1"])}
    out["fusions"][name] = rec
    t = rec["test"][str(lam_best)]
    print(f"{name}: dev lam {lam_best} test r10 {t['summary']['all']['r10']:.4f}  vs C {t['summary']['all']['d_r10']}  vs E1 {t['vs_E1']['all']['d_r10']}", flush=True)
out["reference_test_r10"] = {"C": r4(base["C"][:, 0].mean()), "E1_C+bm25@0.5": r4(e1), "stock_shimmer": r4(base["stock"][:, 0].mean())}
json.dump(out, open(RESULTS / "f.json", "w"), indent=1)
