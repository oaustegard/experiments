"""Compare the arms' sentence scores against HotpotQA's supporting facts; write results/metrics.json.

    python3 run/evaluate.py [--dataset hotpot|2wiki] [--arms provence,skimmer,bm25,random,...]

Writes results/metrics.json (hotpot, the four original arms) or results/metrics_<dataset>[_<tag>].json.

Per question (titles excluded): ROC AUC over its sentences; supporting-fact recall and all-facts-kept at fixed keep
fractions of sentences; and, at Provence's own decisions (thresholds 0.1 and 0.5), the characters it keeps, with the
other arms given the same per-question character budget (sentences taken in score order, any that do not fit
skipped). Paired bootstrap (2,000 resamples of questions) for AUC differences.
"""
import argparse, json, math
from pathlib import Path
import numpy as np
from sklearn.metrics import roc_auc_score

HERE = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser()
ap.add_argument("--dataset", default="hotpot", choices=["hotpot", "2wiki"])
ap.add_argument("--arms", default="provence,skimmer,bm25,random")
ap.add_argument("--tag", default="")
A = ap.parse_args()
ARMS = A.arms.split(",")
assert ARMS[0] == "provence", "Provence's operating points set the character budgets"
SUF = "" if A.dataset == "hotpot" else f"_{A.dataset}"
items = {json.loads(l)["id"]: json.loads(l) for l in open(HERE / ("data/items.jsonl" if A.dataset == "hotpot" else "data/items_2wiki.jsonl"))}
S = {a: json.load(open(HERE / f"out/scores_{a}{SUF}.json")) for a in ARMS}
ids = [i for i in items if all(i in S[a] for a in ARMS)]
rng = np.random.default_rng(0)


def flat(it, arm_scores):
    g, s, c = [], [], []
    for p, sc in zip(it["paragraphs"], arm_scores):
        g += p["gold"]; s += sc; c += [len(x) for x in p["sents"]]
    return np.array(g, bool), np.array(s, float), np.array(c, float)


def pick_budget(s, c, budget):
    keep, used = np.zeros(len(s), bool), 0.0
    for i in np.argsort(-s, kind="stable"):
        if used + c[i] <= budget:
            keep[i] = True; used += c[i]
    return keep


def ci(x):
    x = np.asarray(x); bs = [x[rng.integers(0, len(x), len(x))].mean() for _ in range(2000)]
    return [round(float(x.mean()), 4), round(float(np.percentile(bs, 2.5)), 4), round(float(np.percentile(bs, 97.5)), 4)]


out = {"n_questions": len(ids), "arms": {}, "paired_auc": {}, "by_type": {}}
auc = {a: [] for a in ARMS}
per = {a: {"rec20": [], "all20": [], "rec33": [], "all33": [], "op": {"0.1": [], "0.5": []}} for a in ARMS}
prov_op = {"0.1": [], "0.5": []}
types = [items[i]["type"] for i in ids]
for i in ids:
    it = items[i]
    gp, _, c = flat(it, S["provence"][i]["scores"])
    budgets = {}
    for th in ("0.1", "0.5"):
        k = np.array([x for para in S["provence"][i]["keep"][th] for x in para], bool)
        budgets[th] = float(c[k].sum())
        prov_op[th].append({"kept_chars": budgets[th] / c.sum(), "rec": k[gp].mean(), "all": bool(k[gp].all())})
    for a in ARMS:
        g, s, c = flat(it, S[a][i]["scores"])
        auc[a].append(roc_auc_score(g, s))
        n = len(s); order = np.argsort(-s, kind="stable")
        for f, tag in ((0.20, "20"), (1 / 3, "33")):
            k = np.zeros(n, bool); k[order[:math.ceil(f * n)]] = True
            per[a]["rec" + tag].append(k[g].mean()); per[a]["all" + tag].append(bool(k[g].all()))
        for th in ("0.1", "0.5"):
            k = pick_budget(s, c, budgets[th])
            per[a]["op"][th].append({"rec": k[g].mean(), "all": bool(k[g].all())})

for a in ARMS:
    out["arms"][a] = {
        "auc": ci(auc[a]),
        "recall_at_20pct": round(float(np.mean(per[a]["rec20"])), 4), "all_facts_at_20pct": round(float(np.mean(per[a]["all20"])), 4),
        "recall_at_33pct": round(float(np.mean(per[a]["rec33"])), 4), "all_facts_at_33pct": round(float(np.mean(per[a]["all33"])), 4),
        "at_provence_budget": {th: {"recall": round(float(np.mean([x["rec"] for x in per[a]["op"][th]])), 4),
                                    "all_facts": round(float(np.mean([x["all"] for x in per[a]["op"][th]])), 4)}
                               for th in ("0.1", "0.5")},
        "sec_per_question_median": round(float(np.median([S[a][i]["sec"] for i in ids])), 4),
    }
    out["by_type"][a] = {t: round(float(np.mean([x for x, ty in zip(auc[a], types) if ty == t])), 4)
                         for t in sorted(set(types))}
out["provence_operating_points"] = {th: {"kept_char_share": round(float(np.mean([x["kept_chars"] for x in v])), 4),
                                         "recall": round(float(np.mean([x["rec"] for x in v])), 4),
                                         "all_facts": round(float(np.mean([x["all"] for x in v])), 4)}
                                    for th, v in prov_op.items()}
PAIRS = [(x, y) for x, y in (("provence", "skimmer"), ("provence", "bm25"), ("skimmer", "bm25"), ("skimmer", "random")) if x in ARMS and y in ARMS]
PAIRS += [(x, y) for x in ARMS if x not in ("provence", "skimmer", "bm25", "random") for y in ("skimmer", "provence", "bm25") if y in ARMS]
for a, b in PAIRS:
    d = np.array(auc[a]) - np.array(auc[b])
    out["paired_auc"][f"{a}_minus_{b}"] = ci(d) + [int((d > 0).sum()), int((d < 0).sum())]
out["n_by_type"] = {t: types.count(t) for t in sorted(set(types))}
(HERE / "results").mkdir(exist_ok=True)
name = "metrics.json" if A.dataset == "hotpot" and not A.tag else f"metrics_{A.dataset}{'_' + A.tag if A.tag else ''}.json"
(HERE / "results" / name).write_text(json.dumps(out, indent=1))
print(json.dumps(out, indent=1))
