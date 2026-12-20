"""ROUGE recall of each arm's extract against the paper's own abstract; write results/metrics.json.

    python3 run/evaluate.py

Budgets of 250, 500 and 1,000 words. Selection: per-question arms ("q") take sentences round robin, each question
its next-best unchosen sentence; single-score arms ("s") take the best sentences in order. Any sentence that
would overflow the budget is skipped, and filling continues. Extracts are rejoined in document order. Position
arms (lead, lead+tail, random) and a greedy ROUGE-2 oracle need no scores. Paired bootstrap against lead+tail
(planned) and against lead (added after the run, when lead turned out stronger). Each entry: mean, 95% CI, wins, losses.
"""
import json, random
from pathlib import Path
import numpy as np
from rouge_score import rouge_scorer

HERE = Path(__file__).resolve().parents[1]
BUDGETS = (250, 500, 1000)
papers = [json.loads(l) for l in open(HERE / "data/papers.jsonl")]
R = rouge_scorer.RougeScorer(["rouge1", "rouge2"], use_stemmer=True)
rng = np.random.default_rng(0)


def fill(order, words, budget):
    keep, used = [], 0
    for i in order:
        if i not in keep and used + words[i] <= budget:
            keep.append(i); used += words[i]
    return keep


def round_robin(qs, words, budget):
    ranks = [list(np.argsort(-np.array(s), kind="stable")) for s in qs]
    keep, used, ptr = [], 0, [0] * len(qs)
    while True:
        moved = False
        for k, r in enumerate(ranks):
            while ptr[k] < len(r) and (r[ptr[k]] in keep or used + words[r[ptr[k]]] > budget):
                ptr[k] += 1
            if ptr[k] < len(r):
                keep.append(r[ptr[k]]); used += words[r[ptr[k]]]; moved = True
        if not moved:
            return keep


def recall(p, keep):
    text = " ".join(p["sents"][i] for i in sorted(keep))
    s = R.score(p["abstract"], text)
    return s["rouge1"].recall, s["rouge2"].recall


def oracle(p, words, budget):
    keep, best = [], 0.0
    while True:
        cand = None
        for i in range(len(p["sents"])):
            if i in keep or sum(words[j] for j in keep) + words[i] > budget:
                continue
            r2 = recall(p, keep + [i])[1]
            if r2 > best + 1e-9:
                best, cand = r2, i
        if cand is None:
            return keep
        keep.append(cand)


ORACLE = HERE / "out/oracle.json"                     # greedy oracle is slow (~10 min); cached per paper and budget
oracle_cache = json.loads(ORACLE.read_text()) if ORACLE.exists() else {}
arms = {}
for f in sorted((HERE / "out").glob("scores_*.json")):
    arms[f.stem[len("scores_"):]] = json.loads(f.read_text())
res = {}
for p in papers:
    words = [len(s.split()) for s in p["sents"]]; n = len(words)
    for b in BUDGETS:
        sel = {"lead": fill(range(n), words, b),
               "lead_tail": fill(list(range(n)), words, b // 2) + fill(list(range(n - 1, -1, -1)), words, b - b // 2),
               "random": fill(random.Random(p["id"]).sample(range(n), n), words, b)}
        if b <= 500:
            k = f"{p['id']}:{b}"
            if k not in oracle_cache:
                oracle_cache[k] = [int(i) for i in oracle(p, words, b)]
            sel["oracle"] = oracle_cache[k]
        for name, D in arms.items():
            if p["id"] not in D:
                continue
            d = D[p["id"]]
            sel[name] = round_robin(d["q"], words, b) if "q" in d else fill(list(np.argsort(-np.array(d["s"]), kind="stable")), words, b)
        for name, keep in sel.items():
            r1, r2 = recall(p, keep)
            res.setdefault(name, {}).setdefault(str(b), []).append((p["id"], r1, r2))


ORACLE.write_text(json.dumps(oracle_cache))


def ci(x):
    x = np.asarray(x); bs = [x[rng.integers(0, len(x), len(x))].mean() for _ in range(2000)]
    return [round(float(x.mean()), 4), round(float(np.percentile(bs, 2.5)), 4), round(float(np.percentile(bs, 97.5)), 4)]


out = {"n_papers": len(papers), "budgets_words": list(BUDGETS), "arms": {}, "vs_lead_tail_rouge2": {}, "vs_lead_rouge2": {}}
for name, by_b in res.items():
    out["arms"][name] = {b: {"n": len(v), "rouge1_recall": round(float(np.mean([x[1] for x in v])), 4),
                             "rouge2_recall": ci([x[2] for x in v])} for b, v in by_b.items()}
    if name != "lead_tail":
        out["vs_lead_tail_rouge2"][name] = {}
        for b, v in by_b.items():
            base = {i: r2 for i, _, r2 in res["lead_tail"][b]}
            d = [r2 - base[i] for i, _, r2 in v if i in base]
            out["vs_lead_tail_rouge2"][name][b] = ci(d) + [int(sum(x > 0 for x in d)), int(sum(x < 0 for x in d))]
    # Added after the run: lead, not lead+tail, turned out to be the stronger position baseline.
    if name != "lead":
        out["vs_lead_rouge2"][name] = {}
        for b, v in by_b.items():
            base = {i: r2 for i, _, r2 in res["lead"][b]}
            d = [r2 - base[i] for i, _, r2 in v if i in base]
            out["vs_lead_rouge2"][name][b] = ci(d) + [int(sum(x > 0 for x in d)), int(sum(x < 0 for x in d))]
(HERE / "results").mkdir(exist_ok=True)
(HERE / "results/metrics.json").write_text(json.dumps(out, indent=1))
for name in sorted(out["arms"], key=lambda k: -out["arms"][k]["500"]["rouge2_recall"][0]):
    print(f"{name:28s}", "  ".join(f"{b}: R2 {out['arms'][name][b]['rouge2_recall'][0]:.3f} R1 {out['arms'][name][b]['rouge1_recall']:.3f}" for b in out["arms"][name]))
