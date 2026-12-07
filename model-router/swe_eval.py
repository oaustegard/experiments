#!/usr/bin/env python3
"""Score prompt-only predictors of Haiku 5.5's first-attempt failures on swe-ladder's 295 tasks -> results/swe.json.
Arms trained on the outcomes themselves use stratified 5-fold CV, repeated over 20 shuffles."""
import json
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from common import HERE, TIERS, load, is_test, auroc, boot_ci
from feats import matrix, jev_vec

R = [json.loads(l) for l in open(HERE / "data" / "swe.jsonl")]
y = np.array([not r["haiku_resolved"] for r in R])
P = np.array([[r["jev"]["tier"][k] for k in TIERS] for r in R])
res = {"n": len(R), "haiku_failed": int(y.sum()), "jev_top_pick": {k: int((P.argmax(1) == i).sum()) for i, k in enumerate(TIERS)},
       "fail_rate_by_jev_pick": {k: float(y[P.argmax(1) == i].mean()) for i, k in enumerate(TIERS) if (P.argmax(1) == i).any()}, "arms": {}}


def arm(name, s):
    s = np.asarray(s, float)
    res["arms"][name] = {"auroc": auroc(y, s), "ci": boot_ci(lambda b: auroc(y[b], s[b]), len(y))}
    print(f"{name:58s} AUROC {res['arms'][name]['auroc']:.3f} {[round(v, 3) for v in res['arms'][name]['ci']]}")


arm("repository (sympy vs django)", [r["id"].startswith("sympy") for r in R])
arm("issue length", [len(r["prompt"]) for r in R])
arm("jev, expected tier (incumbent read)", P @ np.arange(4))
# the calibrator trained on the archive's hindsight labels, applied to the issues unchanged
T = [t for t in load() if t.get("opus") and not is_test(t)]
m = make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=5000)).fit(
    matrix(T, "J"), [TIERS.index(t["opus"]["tier"]) for t in T])
X = np.array([jev_vec(r) for r in R])
pc = np.zeros((len(R), 4)); pc[:, m.classes_] = m.predict_proba(X)
arm("jev + calibrator from the archive, expected tier", pc @ np.arange(4))
res["calibrated_top_pick"] = {k: int((pc.argmax(1) == i).sum()) for i, k in enumerate(TIERS)}


def cv(make, feats, reps=20):
    out = np.zeros(len(R))
    for s in range(reps):
        for a, b in StratifiedKFold(5, shuffle=True, random_state=s).split(feats if not isinstance(feats, list) else np.zeros(len(R)), y):
            if isinstance(feats, list):
                v = TfidfVectorizer(ngram_range=(1, 2), min_df=2, sublinear_tf=True, max_features=20000).fit([feats[i] for i in a])
                A, B = v.transform([feats[i] for i in a]), v.transform([feats[i] for i in b])
            else:
                A, B = feats[a], feats[b]
            out[b] += make().fit(A, y[a]).predict_proba(B)[:, 1]
    return out / reps


arm("trained on outcomes: logistic over jev outputs (CV)", cv(lambda: make_pipeline(StandardScaler(), LogisticRegression(C=0.05, max_iter=5000)), X))
arm("trained on outcomes: word n-grams of the issue (CV)", cv(lambda: LogisticRegression(C=1.0, max_iter=5000, class_weight="balanced"), [r["prompt"] for r in R]))
json.dump(res, open(HERE / "results" / "swe.json", "w"), indent=1)
print(res["jev_top_pick"], res["calibrated_top_pick"], res["fail_rate_by_jev_pick"])
