#!/usr/bin/env python3
"""The session-start decision: from the first prompt alone, the strongest tier any turn of the session turned
out to need (Opus's hindsight labels). Fit on sessions that started in the training period, scored on the rest."""
import collections, json
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from common import HERE, TIERS, load, is_test, auroc, boot_ci
from feats import matrix

T = [t for t in load() if t.get("opus")]
S = collections.defaultdict(list)
for t in T:
    S[t["sid"]].append(t)
first, need, tokens = [], [], []
for sid, ts in S.items():
    ts.sort(key=lambda t: t["idx"])
    if ts[0]["idx"] != 0:
        continue
    first.append(ts[0]); need.append(max(TIERS.index(t["opus"]["tier"]) for t in ts)); tokens.append(sum(t["out_tokens"] for t in ts))
need, tokens = np.array(need), np.array(tokens, float)
te = np.array([is_test(t) for t in first]); tr = ~te
print("sessions", len(first), "train", tr.sum(), "test", te.sum(), "test need", np.bincount(need[te], minlength=4).tolist())
J = np.array([[t["jev"]["tier"][k] for k in TIERS] for t in first])
res = {"n_test": int(te.sum()), "need_test": np.bincount(need[te], minlength=4).tolist(), "arms": {}}


def report(name, P):
    y, p = need[te], P[te]
    pick = p.argmax(1)
    r = {"exact": float((pick == y).mean()), "under": float((pick < y).mean()), "over": float((pick > y).mean()),
         "under_token_share": float(tokens[te][pick < y].sum() / tokens[te].sum())}
    for cut in (2, 3):
        s = p[:, cut:].sum(1)
        if np.ptp(s) > 0:
            r[f"auc_ge_{TIERS[cut]}"] = auroc(y >= cut, s); r[f"auc_ge_{TIERS[cut]}_ci"] = boot_ci(lambda b: auroc(y[b] >= cut, s[b]), len(y))
    res["arms"][name] = r
    print(f"{name:40s} exact {r['exact']:.3f} under {r['under']:.3f} (tokens {r['under_token_share']:.3f}) over {r['over']:.3f} "
          f"auc>=opus {r.get('auc_ge_opus', float('nan')):.3f} auc>=fable {r.get('auc_ge_fable', float('nan')):.3f} {r.get('auc_ge_fable_ci')}")


prior = np.tile(np.bincount(need[tr], minlength=4) / tr.sum(), (len(first), 1))
report("prior (most common need)", prior)
report("jev, top pick on the first prompt", J)
for g in ("J", "JD", "D"):
    X = matrix(first, g)
    m = make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=5000)).fit(X[tr], need[tr])
    P = np.zeros((len(first), 4)); P[:, m.classes_] = m.predict_proba(X)
    report({"J": "jev + calibrator", "JD": "jev + calibrator + prompt counts", "D": "non-neural counts and lexicons"}[g], P)
(HERE / "results").mkdir(exist_ok=True)
json.dump(res, open(HERE / "results" / "session.json", "w"), indent=1)
