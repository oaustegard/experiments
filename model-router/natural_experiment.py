#!/usr/bin/env python3
"""Do turns that ran at a higher effort get corrected less? Uses effort variation already in the archive (the
session default moved between low, medium and high), stratified by Jev's median rating, Opus turns only.

    python3 natural_experiment.py   -> results/natural_experiment.json   (needs data/ from extract, escalator_replay, outcome_label)
"""
import collections, json
from pathlib import Path
import numpy as np

H = Path(__file__).parent
R = ["trivial", "routine", "moderate", "hard"]
rd = lambda f: map(json.loads, open(H / "data" / f))
esc = {r["id"]: r["rating"] for r in rd("jev_esc.jsonl") if "rating" in r}
cor = {r["id"]: r["p"] >= 0.5 for r in rd("jev_corrected.jsonl") if r["p"] is not None}


def median(p):
    c = 0.0
    for r in reversed(R):
        c += p[r]
        if c >= 0.5 - 1e-9:
            return r


rng = np.random.default_rng(0)
rows = [dict(r=median(esc[t["id"]]), e=t["first_effort"], sid=t["sid"], y=cor.get(t["id"]), out=t["out_tokens"],
             short=t["n_tools"] <= 3) for t in rd("turns.jsonl")
        if t["id"] in esc and any("opus" in m for m in t["models"]) and t["first_effort"]]
res = {"n_opus_turns": len(rows)}
n, tok = collections.Counter(r["r"] for r in rows), collections.Counter()
for r in rows:
    tok[r["r"]] += r["out"]
res["share_by_rating"] = {k: {"turns": n[k] / len(rows), "output_tokens": tok[k] / sum(tok.values())} for k in R}
rt = [r for r in rows if r["r"] == "routine"]   # what replay_effort.py can reach: routine turns with at most three tool calls
res["short_routine"] = {"share_of_routine_turns": float(np.mean([r["short"] for r in rt])),
                        "share_of_routine_output_tokens": sum(r["out"] for r in rt if r["short"]) / sum(r["out"] for r in rt)}
lab = [r for r in rows if r["y"] is not None]
res["corrected"] = {k: {e: {"n": len(v), "rate": float(np.mean(v)) if v else None}
                        for e in ("low", "medium", "high", "xhigh") for v in [[r["y"] for r in lab if r["r"] == k and r["e"] == e]]} for k in R}


def diff(rs, a, b):
    """Corrected rate at b minus at a, averaged over ratings by their share of the pooled turns; None if a stratum is empty."""
    d = w = 0.0
    for k in R:
        A = [r["y"] for r in rs if r["r"] == k and r["e"] == a]; B = [r["y"] for r in rs if r["r"] == k and r["e"] == b]
        if A and B:
            d += (len(A) + len(B)) * (np.mean(B) - np.mean(A)); w += len(A) + len(B)
    return d / w if w else None


by = collections.defaultdict(list)
for r in lab:
    by[r["sid"]].append(r)
sids = list(by)
for a, b in (("low", "medium"), ("medium", "high")):
    boot = [diff([x for s in rng.choice(sids, len(sids)) for x in by[s]], a, b) for _ in range(1000)]
    boot = [x for x in boot if x is not None]
    res[f"{b}_minus_{a}"] = {"diff": diff(lab, a, b), "ci": [float(q) for q in np.percentile(boot, [2.5, 97.5])],
                             "n": [sum(r["e"] == a for r in lab), sum(r["e"] == b for r in lab)]}
# turns per arm needed to see a change of d in the corrected rate, 80% power, two-sided 0.05
p = float(np.mean([r["y"] for r in lab])); res["corrected_rate"] = p
res["turns_per_arm_for_drop_of"] = {str(d): int(np.ceil(7.849 * (p * (1 - p) + (p - d) * (1 - p + d)) / d ** 2)) for d in (0.03, 0.05, 0.08)}
json.dump(res, open(H / "results" / "natural_experiment.json", "w"), indent=1)
print(json.dumps(res, indent=1))
