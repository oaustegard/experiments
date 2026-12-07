"""Dev harness: grouped 5-fold CV inside the training period, scored on the two-judge gold."""
import numpy as np
from sklearn.model_selection import GroupKFold
from common import TIERS, EFFORTS, load, is_test, gold, auroc

_T = None


def train_turns():
    global _T
    if _T is None:
        _T = [t for t in load() if t.get("opus") and not is_test(t)]
    return _T


def folds(tr):
    return list(GroupKFold(5).split(tr, groups=[t["sid"] for t in tr]))


def score(tr, P, name=""):
    """P: {'tier': n×4, 'effort': n×4}. Prints exact vs gold, AUROC of the two cuts that matter, log loss vs Opus."""
    row = [name]
    for f, lv, cut in (("tier", TIERS, 2), ("effort", EFFORTS, 2)):
        if f not in P:
            continue
        g = [gold(t, f) for t in tr]
        k = [i for i, v in enumerate(g) if v is not None]
        y = np.array([lv.index(g[i]) for i in k]); p = P[f][k]
        yo = np.array([lv.index(t["opus"][f]) for t in tr])
        ll = -np.log(np.clip(P[f][np.arange(len(tr)), yo], 1e-9, 1)).mean()
        row.append(f"{f}: exact {np.mean(p.argmax(1) == y):.3f} under {np.mean(p.argmax(1) < y):.3f} "
                   f"auc>={lv[cut]} {auroc(y >= cut, p[:, cut:].sum(1)):.3f} auc>={lv[1]} {auroc(y >= 1, p[:, 1:].sum(1)):.3f} ll {ll:.3f}")
    print(" | ".join(row), flush=True)


def jev_probs(tr):
    Pt = np.array([[t["jev"]["tier"][k] for k in TIERS] for t in tr])
    e = np.array([[t["jev"]["effort"][k] for k in ("low", "high", "xhigh")] for t in tr])
    Pe = np.stack([e[:, 0] * 0.6, e[:, 0] * 0.4, e[:, 1], e[:, 2]], 1)   # Jev has no "medium": split low
    return {"tier": Pt, "effort": Pe}


def cv_dense(tr, X, mk, targets=("tier", "effort")):
    """Out-of-fold probabilities of a dense-feature model, one fit per target and fold, trained on Opus's labels."""
    lv = {"tier": TIERS, "effort": EFFORTS}
    n = len(tr)
    P = {f: np.zeros((n, 4)) for f in targets}
    for a, b in folds(tr):
        for f in targets:
            y = np.array([lv[f].index(t["opus"][f]) for t in tr])
            m = mk().fit(X[a], y[a])
            tmp = np.zeros((len(b), 4)); tmp[:, m.classes_] = m.predict_proba(X[b])
            P[f][b] = tmp
    return P
