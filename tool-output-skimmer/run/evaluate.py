"""Score every arm on the same test labels and print one table with paired-bootstrap CIs against BM25.

    python3 run/evaluate.py --labels out/labels_helium_test.jsonl --scores sparseup=out/scores_sparseup_test.jsonl.gz ...
        [--also lite=out/labels_lite_test.jsonl]   # re-score every arm with a second judge as reference
        --out results/eval_main.json

Baselines (random, head+tail, BM25) are computed here. Test set = ids that have labels and scores for every arm.
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, evaluate, bootstrap_diff
from baselines import head_tail, bm25


def lab(p):
    return {r["id"]: r["needed"] for r in load(p)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="data/rg0.jsonl.gz"); ap.add_argument("--labels", required=True)
    ap.add_argument("--scores", nargs="*", default=[]); ap.add_argument("--also", nargs="*", default=[])
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    S = {s["id"]: s for s in load(a.data)}
    L = lab(a.labels)
    arms = {}
    for kv in a.scores:
        k, p = kv.split("=", 1); arms[k] = {r["id"]: r["scores"] for r in load(p)}
    ids = [i for i in L if i in S and len(L[i]) == len(S[i]["lines"]) and all(i in v for v in arms.values())]
    rng = np.random.default_rng(0)
    base = {"random": {i: rng.random(len(S[i]["lines"])).tolist() for i in ids},
            "head_tail": {i: head_tail(len(S[i]["lines"])) for i in ids},
            "bm25": {i: bm25(S[i]["query"], S[i]["lines"]) for i in ids}}
    allarms = {**base, **arms}
    res = {"n_outputs": len(ids), "reference": a.labels, "arms": {}}
    refs = {"main": L, **{kv.split("=", 1)[0]: lab(kv.split("=", 1)[1]) for kv in a.also}}
    for rname, R in refs.items():
        rid = [i for i in ids if i in R and len(R[i]) == len(S[i]["lines"])]
        T = [{**S[i], "y": R[i]} for i in rid]
        for name, sc in allarms.items():
            m = evaluate(T, [sc[i] for i in rid])
            if name != "bm25":
                m["auc_vs_bm25"] = bootstrap_diff(T, [sc[i] for i in rid], [allarms["bm25"][i] for i in rid])
            res["arms"].setdefault(name, {})[rname] = m
    Path(a.out).write_text(json.dumps(res, indent=1))
    print(f"{len(ids)} test outputs; reference {a.labels}")
    for name, r in res["arms"].items():
        m = r["main"]; d = m.get("auc_vs_bm25")
        extra = "  ".join(f"{k}:{r[k]['macro_auc']:.3f}" for k in r if k != "main")
        print(f"{name:14s} macroAUC {m['macro_auc']:.3f}  pooled {m['pooled_auc']:.3f}  rec@30 {m['recall@keep30']:.3f}  rec@50 {m['recall@keep50']:.3f}"
              + (f"  vsBM25 {d[0]:+.3f} [{d[1]:+.3f},{d[2]:+.3f}]" if d else "") + ("  | " + extra if extra else ""))


if __name__ == "__main__":
    main()
