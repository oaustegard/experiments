#!/usr/bin/env python3
"""What the outcome labels say, and whether they agree with the hindsight judges.

  1. Dispatches: share rejected (Jev P >= 0.5) or redone, by the model that ran them and by subagent type.
  2. Turns: share corrected by the next prompt; agreement with the judges' own `corrected` and `trouble` flags;
     correction rate by whether the turn ran below the effort the judges said it needed.
  3. Prediction at prompt time: AUROC of Jev's escalator rating, P(moderate or harder), for a correction.

    python3 outcome_eval.py   -> results/outcomes.json and a table
"""
import json, collections
import numpy as np
from common import HERE, EFFORTS, gold, auroc, boot_ci, load

TIER = lambda m: next((t for t in ("haiku", "sonnet", "opus", "fable") if t in (m or "").lower()), "other")
rd = lambda n: {r["id"]: r["p"] for r in map(json.loads, open(HERE / "data" / f"jev_{n}.jsonl")) if r["p"] is not None}
rej, cor = rd("rejected"), rd("corrected")
res = {}


def rate(xs):
    xs = np.asarray(xs, float)
    return {"n": len(xs), "rate": float(xs.mean()) if len(xs) else None,
            "ci": boot_ci(lambda s: xs[s].mean(), len(xs)) if len(xs) > 9 else None}


# 1. dispatches
D = [d for d in map(json.loads, open(HERE / "data" / "dispatches.jsonl")) if d["id"] in rej]
for d in D:
    d["bad"] = rej[d["id"]] >= 0.5 or d["redo"] or d.get("is_error", False)
res["dispatch_n"] = len(D)
res["dispatch_by_model"] = {m: rate([d["bad"] for d in D if TIER(d.get("model")) == m]) for m in ("haiku", "sonnet", "opus", "fable")}
types = [t for t, n in collections.Counter(d["type"] for d in D).most_common() if n >= 20]
res["dispatch_by_type_model"] = {t: {m: rate([d["bad"] for d in D if d["type"] == t and TIER(d.get("model")) == m])
                                     for m in ("haiku", "sonnet", "opus")} for t in types}
print(f"dispatches labelled: {len(D)}; bad = Jev P(rejected) >= 0.5, or redone, or errored")
for m, r in res["dispatch_by_model"].items():
    print(f"  {m:7s} n {r['n']:5d}  bad {r['rate']:.3f}  {r['ci']}")
for t, row in res["dispatch_by_type_model"].items():
    print(f"  {t:16s} " + "  ".join(f"{m} {r['rate']:.2f} (n {r['n']})" for m, r in row.items() if r["n"]))

# 2. turns
allt = {}
for t in map(json.loads, open(HERE / "data" / "turns_all.jsonl")):
    if t["kind"] == "human":
        allt[t.get("id") or f"{t['sid'][:8]}#{t['idx']}"] = t
C = {i: p >= 0.5 for i, p in cor.items() if i in allt}
res["turns_labelled"] = len(C)
res["corrected_rate"] = rate(list(C.values()))
print(f"\nturns with a next human prompt, labelled: {len(C)}; corrected {res['corrected_rate']['rate']:.3f}")
L = [t for t in load() if t.get("opus") and t["id"] in C]
for flag in ("corrected", "trouble"):
    y = np.array([t["opus"][flag] for t in L]); s = np.array([cor[t["id"]] for t in L])
    res[f"agree_judge_{flag}"] = {"n": len(L), "auroc": auroc(y, s), "judge_rate": float(y.mean()),
                                  "both": int(((s >= 0.5) & y).sum()), "jev_only": int(((s >= 0.5) & ~y).sum()),
                                  "judge_only": int(((s < 0.5) & y).sum())}
    print(f"  Jev correction vs judge '{flag}': AUROC {res[f'agree_judge_{flag}']['auroc']:.3f} on {len(L)} turns")
ran = {"low": 0, "medium": 1, "high": 2, "xhigh": 3, "max": 4}
under, ok = [], []
for t in L:
    g, e = gold(t, "effort"), str(t.get("first_effort") or "")
    if g is None or e not in ran:
        continue
    (under if ran[e] < EFFORTS.index(g) else ok).append(C[t["id"]])
res["corrected_if_under_effort"] = rate(under); res["corrected_if_effort_ok"] = rate(ok)
print(f"  corrected when the turn ran below the judged effort: {rate(under)['rate']:.3f} (n {len(under)}); "
      f"at or above: {rate(ok)['rate']:.3f} (n {len(ok)})")

# 3. prompt-time prediction
esc = {r["id"]: r for r in map(json.loads, open(HERE / "data" / "jev_esc.jsonl")) if "rating" in r}
k = [i for i in C if i in esc]
y = np.array([C[i] for i in k]); s = np.array([esc[i]["rating"]["moderate"] + esc[i]["rating"]["hard"] for i in k])
res["escalator_predicts_correction"] = {"n": len(k), "auroc": auroc(y, s), "ci": boot_ci(lambda b: auroc(y[b], s[b]), len(k))}
print(f"  escalator P(moderate or harder) predicting a correction: AUROC {res['escalator_predicts_correction']['auroc']:.3f} "
      f"{res['escalator_predicts_correction']['ci']} on {len(k)} turns")
json.dump(res, open(HERE / "results" / "outcomes.json", "w"), indent=1, default=float)
