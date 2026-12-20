"""Round 2: an extract that starts with the paper's opening and fills the rest by question. Writes results/mix.json.

    python3 run/mix.py

For each scored arm and each lead share f in {0, 0.25, 0.5, 0.75, 1}, the extract takes the opening sentences up to
f x budget words, then the arm's usual selection (round robin by question, or best-first for a single score) fills
the remaining budget, skipping sentences already taken. f is chosen per arm on papers 0-49 (mean ROUGE-2 recall over
the three budgets) and reported on papers 50-99, with a paired bootstrap against lead alone on those 50.
"""
import json
from pathlib import Path
import numpy as np
from rouge_score import rouge_scorer

HERE = Path(__file__).resolve().parents[1]
BUDGETS = (250, 500, 1000)
SHARES = (0.0, 0.25, 0.5, 0.75, 1.0)
ARMS = ["provence", "bm25_comb", "mix_squad_hotpot", "mix_squad_hotpot_comb", "mix_squad", "mix_squad_comb"]
papers = [json.loads(l) for l in open(HERE / "data/papers.jsonl")]
R = rouge_scorer.RougeScorer(["rouge2"], use_stemmer=True)
rng = np.random.default_rng(0)
DEV, TEST = papers[:50], papers[50:]


def r2(p, keep):
    return R.score(p["abstract"], " ".join(p["sents"][i] for i in sorted(keep)))["rouge2"].recall


def lead(words, budget, keep=None):
    keep = list(keep or []); used = sum(words[i] for i in keep)
    for i in range(len(words)):
        if i not in keep and used + words[i] <= budget:
            keep.append(i); used += words[i]
    return keep


def rank_fill(rankings, words, budget, keep):
    """Round robin over one or more rankings, starting from `keep`; skips what is taken or would overflow."""
    keep = list(keep); used = sum(words[i] for i in keep); ptr = [0] * len(rankings)
    while True:
        moved = False
        for k, r in enumerate(rankings):
            while ptr[k] < len(r) and (r[ptr[k]] in keep or used + words[r[ptr[k]]] > budget):
                ptr[k] += 1
            if ptr[k] < len(r):
                keep.append(r[ptr[k]]); used += words[r[ptr[k]]]; moved = True
        if not moved:
            return keep


def extract(p, d, f, budget):
    words = [len(s.split()) for s in p["sents"]]
    head = []
    used = 0
    for i in range(len(words)):          # opening sentences up to f x budget
        if used + words[i] > f * budget:
            break
        head.append(i); used += words[i]
    rankings = [list(np.argsort(-np.array(s), kind="stable")) for s in (d["q"] if "q" in d else [d["s"]])]
    return rank_fill(rankings, words, budget, head)


def ci(x):
    x = np.asarray(x); bs = [x[rng.integers(0, len(x), len(x))].mean() for _ in range(2000)]
    return [round(float(x.mean()), 4), round(float(np.percentile(bs, 2.5)), 4), round(float(np.percentile(bs, 97.5)), 4)]


lead_r2 = {(p["id"], b): r2(p, lead([len(s.split()) for s in p["sents"]], b)) for p in papers for b in BUDGETS}
out = {"shares": SHARES, "dev": "papers 0-49", "test": "papers 50-99", "arms": {},
       "lead_test": {b: ci([lead_r2[(p["id"], b)] for p in TEST]) for b in BUDGETS}}
for name in ARMS:
    D = json.loads((HERE / f"out/scores_{name}.json").read_text())
    dev = {f: float(np.mean([r2(p, extract(p, D[p["id"]], f, b)) for p in DEV for b in BUDGETS])) for f in SHARES}
    best = max(SHARES, key=lambda f: dev[f])
    test = {}
    for b in BUDGETS:
        vals = [r2(p, extract(p, D[p["id"]], best, b)) for p in TEST]
        diff = [v - lead_r2[(p["id"], b)] for v, p in zip(vals, TEST)]
        test[b] = {"rouge2_recall": ci(vals), "vs_lead": ci(diff) + [int(sum(x > 0 for x in diff)), int(sum(x < 0 for x in diff))]}
    out["arms"][name] = {"dev_mean_rouge2_by_share": {str(f): round(v, 4) for f, v in dev.items()}, "chosen_share": best, "test": test}
    print(f"{name:24s} share {best:.2f}  dev " + " ".join(f"{f}:{v:.3f}" for f, v in dev.items()))
    print(" " * 26 + "  ".join(f"{b}: {test[b]['rouge2_recall'][0]:.3f} vs lead {test[b]['vs_lead'][0]:+.3f} [{test[b]['vs_lead'][1]:+.3f},{test[b]['vs_lead'][2]:+.3f}]" for b in BUDGETS))
print("lead (test)               " + "  ".join(f"{b}: {out['lead_test'][b][0]:.3f}" for b in BUDGETS))
(HERE / "results/mix.json").write_text(json.dumps(out, indent=1))
