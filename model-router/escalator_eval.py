#!/usr/bin/env python3
"""Score decision rules for the effort-escalator's current Jev question against the hindsight effort labels.

Each rule turns Jev's four rating probabilities into a rating (or none); the mod's own plan() then maps it to
a level on Opus (trivial low, routine medium, moderate high, hard xhigh) and moves the turn from the session's
default (high in CCotw), where an unrated turn is only ever raised to medium. Gold is the effort both hindsight
judges gave. Calibrators are fit on the training period and scored on the held-out period.

    python3 escalator_eval.py   -> results/escalator.json and a table
"""
import json
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from common import HERE, EFFORTS, load, gold, is_test, boot_ci

R = ["trivial", "routine", "moderate", "hard"]
OPUS = {"trivial": "low", "routine": "medium", "moderate": "high", "hard": "xhigh"}
esc = {r["id"]: r for r in map(json.loads, open(HERE / "data" / "jev_esc.jsonl")) if "rating" in r}
T = [t for t in load() if t["id"] in esc and t.get("opus")]
tr = [t for t in T if not is_test(t)]
te = [t for t in T if is_test(t) and gold(t, "effort")]
P = lambda ts: np.array([[esc[t["id"]]["rating"][k] for k in R] for t in ts])
A = lambda ts: np.array([[esc[t["id"]]["asks"][k] for k in ("none", "more", "less")] for t in ts])


def current(p, theta=0.8):
    b = int(p.argmax())
    if p[b] >= theta:
        return b
    return 1 if p[0] + p[1] >= theta else None


def floor_rule(theta):
    """The strongest rating r with P(r or harder) >= theta; theta 0.5 is the median."""
    def f(p):
        for k in (3, 2, 1, 0):
            if p[k:].sum() >= theta:
                return k
    return f


def level(rated, ask, base):
    """effort-escalator plan()/planAsked() on Opus, returning the level the turn runs at."""
    lv = EFFORTS.index
    if ask[1] >= 0.8:
        return max(lv(base), lv("xhigh"))
    if ask[2] >= 0.8:
        target = lv(OPUS[R[max(0, (rated if rated is not None else 1) - 1)]])
        return min(lv(base), target)
    target = lv(OPUS[R[rated if rated is not None else 1]])
    if target > lv(base) or rated is not None:
        return target
    return lv(base)


Pt, At = P(te), A(te)
y = np.array([EFFORTS.index(gold(t, "effort")) for t in te])
Xtr = np.hstack([P(tr), A(tr)]); ytr = np.array([EFFORTS.index(t["opus"]["effort"]) for t in tr])
cal = make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=5000)).fit(Xtr, ytr)
Q = np.zeros((len(te), 4)); Q[:, cal.classes_] = cal.predict_proba(np.hstack([Pt, At]))

rules = {"current: argmax if p >= 0.8": lambda i: current(Pt[i]),
         "current at theta 0.6": lambda i: current(Pt[i], 0.6),
         "median rating": lambda i: floor_rule(0.5)(Pt[i]),
         "P(rating or harder) >= 0.6": lambda i: floor_rule(0.6)(Pt[i]),
         "P(rating or harder) >= 0.4": lambda i: floor_rule(0.4)(Pt[i]),
         "argmax, no threshold": lambda i: int(Pt[i].argmax()),
         "calibrated, median": lambda i: floor_rule(0.5)(Q[i]),
         "calibrated, argmax": lambda i: int(Q[i].argmax())}
res = {"n_test": len(te), "n_train": len(tr), "gold": np.bincount(y, minlength=4).tolist(), "rules": {}}
print(f"held-out turns with gold effort: {len(te)}; gold low/medium/high/xhigh {res['gold']}")
ref = {}
for base in ("high", "medium"):
    print(f"\nsession default {base}")
    print(f"{'rule':34s} exact  [95% CI]        under  over   mae    mean level  raised  lowered")
    for name, f in rules.items():
        lv = np.array([level(f(i), At[i], base) for i in range(len(te))])
        hit = (lv == y).astype(float)
        r = {"exact": hit.mean(), "exact_ci": boot_ci(lambda s: hit[s].mean(), len(y)), "under": (lv < y).mean(),
             "over": (lv > y).mean(), "mae": abs(lv - y).mean(), "mean_level": lv.mean(),
             "raised": (lv > EFFORTS.index(base)).mean(), "lowered": (lv < EFFORTS.index(base)).mean()}
        und = (lv < y).astype(float)
        if name.startswith("current: "):
            ref[base] = (hit, und)
        else:
            dh, du = hit - ref[base][0], und - ref[base][1]
            r["exact_minus_current"] = dh.mean(); r["exact_minus_current_ci"] = boot_ci(lambda s: dh[s].mean(), len(y))
            r["under_minus_current"] = du.mean(); r["under_minus_current_ci"] = boot_ci(lambda s: du[s].mean(), len(y))
        res["rules"][f"{base} | {name}"] = r
        print(f"{name:34s} {r['exact']:.3f}  [{r['exact_ci'][0]:.3f},{r['exact_ci'][1]:.3f}]  {r['under']:.3f}  {r['over']:.3f}  "
              f"{r['mae']:.3f}  {r['mean_level']:.2f}        {r['raised']:.3f}   {r['lowered']:.3f}"
              + (f"   d_exact {r['exact_minus_current']:+.3f} [{r['exact_minus_current_ci'][0]:+.3f},{r['exact_minus_current_ci'][1]:+.3f}]"
                 f" d_under {r['under_minus_current']:+.3f} [{r['under_minus_current_ci'][0]:+.3f},{r['under_minus_current_ci'][1]:+.3f}]"
                 if 'exact_minus_current' in r else ""))
json.dump(res, open(HERE / "results" / "escalator.json", "w"), indent=1, default=float)
