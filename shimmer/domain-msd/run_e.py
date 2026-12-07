"""Arm E: z-fusion with BM25 (per-query standardisation over the union of the two top-100s, as eval/msd.py's zfuse).
Fuses each model arm with BM25 (raw and alias-rewritten text); lambda (BM25 weight) tuned on dev. -> results/e.json"""
import json, sys
import numpy as np
from lib import *

texts, queries = load_fixture(); N = len(texts)
dev = [q for q in queries if q["split"] == "dev"]; test = [q for q in queries if q["split"] == "test"]
selT = [i for i, q in enumerate(queries) if q["split"] == "test"]; selD = [i for i, q in enumerate(queries) if q["split"] == "dev"]
sc = np.load(HERE / "cache_scores.npz"); S = {"stock": sc["S0"], "A": sc["SA"], "B": sc["SB"], "C": sc["SC"]}
for tag in sys.argv[1:]:
    S["D_" + tag] = np.load(HERE / f"cache_S_{tag}.npy")
bm = {"bm25": sc["Sbm"], "bm25_alias": sc["SbmA"]}
pst = per_query(sc["S0"][selT], test, N)
rec = json.load(open(FIX / "results" / "sparseup_test.json"))["rows"]
ptag = np.array([[r["tag_jaccard"]["r10"], r["tag_jaccard"]["mrr"]] for r in rec]); ptf = np.array([[r["tfidf_wc"]["r10"], r["tfidf_wc"]["mrr"]] for r in rec])
alone_dev = {a: per_query(S[a][selD], dev, N)[:, 0].mean() for a in S}
best = max((a for a in S if a != "stock"), key=lambda a: alone_dev[a])
out = {"best_alone_on_dev": best, "alone_dev_r10": {a: r4(v) for a, v in alone_dev.items()}, "fusions": {}}
LAM = [0.25, 0.5, 1.0, 2.0]
def fuse_rows(a, b, lam, sel):
    return np.stack([zfuse(S[a][i].astype(np.float64), bm[b][i].astype(np.float64), lam) for i in sel])
for a in [x for x in S if x != "stock"]:
    for b in bm:
        dv = {lam: per_query(fuse_rows(a, b, lam, selD), dev, N)[:, 0].mean() for lam in LAM}
        lam_best = max(dv, key=dv.get)
        key = f"{a}+{b}"
        out["fusions"][key] = {"dev_r10_by_lambda": {str(k): r4(v) for k, v in dv.items()}, "lambda_dev": lam_best, "test": {}}
        for lam in sorted({1.0, lam_best}):
            p = per_query(fuse_rows(a, b, lam, selT), test, N)
            e = {"summary": summarize(p, test, pst), "vs_alone": summarize(p, test, per_query(S[a][selT], test, N))["all"],
                 "vs_bm25_alias": summarize(p, test, per_query(bm["bm25_alias"][selT], test, N))["all"],
                 "vs_bm25_raw": summarize(p, test, per_query(bm["bm25"][selT], test, N))["all"],
                 "vs_tag_vector": summarize(p, test, ptag)["all"], "vs_tfidf": summarize(p, test, ptf)["all"]}
            out["fusions"][key]["test"][str(lam)] = e
        print(key, "dev best lam", lam_best, "test r10 lam=1 %.4f, lam_dev %.4f" % (out["fusions"][key]["test"]["1.0"]["summary"]["all"]["r10"], out["fusions"][key]["test"][str(lam_best)]["summary"]["all"]["r10"]), flush=True)
# alone vs the recorded per-query baselines
out["alone_vs_recorded"] = {a: {"vs_tag_vector": summarize(per_query(S[a][selT], test, N), test, ptag)["all"], "vs_tfidf": summarize(per_query(S[a][selT], test, N), test, ptf)["all"],
                                "vs_bm25_alias": summarize(per_query(S[a][selT], test, N), test, per_query(bm["bm25_alias"][selT], test, N))["all"]} for a in S if a != "stock"}
out["recorded_test_r10"] = {"tag_vector": r4(ptag[:, 0].mean()), "tfidf": r4(ptf[:, 0].mean()), "tuned_sparseup_v2_note": "0.800 from sparseup-v2-msd-vocab/RESULTS.md; per-query rows not stored, so no paired CI"}
json.dump(out, open(RESULTS / "e.json", "w"), indent=1)
