#!/usr/bin/env python3
"""Score a local letter readout against the hosted Jev ratings of the same turns.

    python3 local_score.py DIR FETCHED [--fit FITDIR FITFETCHED] [--save results/x.json]

DIR holds what local_prompts.py wrote, FETCHED the bridge job's output (lp_<variant>.npy, result JSON).
Both sides are read by the escalator's rule: the median of the four ratings. `+offset` adds one constant per letter,
fitted on the dev turns, which corrects a model that favours some letters whatever the turn says.
"""
import argparse, collections, json
from pathlib import Path
import numpy as np
from local_prompts import H, R
from common import auroc

esc = {r["id"]: r["rating"] for r in map(json.loads, open(H / "data/jev_esc.jsonl")) if "rating" in r}


def soft(z):
    e = np.exp(z - z.max(1, keepdims=True))
    return e / e.sum(1, keepdims=True)


def median(P):
    tail = np.cumsum(P[:, ::-1], 1)[:, ::-1]               # P(this rating or harder)
    return np.array([max(k for k in range(4) if t[k] >= 0.5 - 1e-9 or k == 0) for t in tail])


def fit_offset(Z, J):
    """Cross-entropy to Jev's probabilities over a temperature and one offset per letter."""
    from scipy.optimize import minimize
    f = lambda w: -(J * np.log(soft(Z * np.exp(w[0]) + np.r_[0, w[1:]]) + 1e-12)).sum(1).mean() + 1e-3 * (w ** 2).sum()
    return minimize(f, np.zeros(4), method="Nelder-Mead", options={"maxiter": 4000}).x


def load(d, got):
    turns = json.loads((d / "turns.json").read_text())
    Z = {f.stem[3:].replace("_shots", "+shots"): np.load(f) for f in sorted(got.glob("lp_*.npy"))}
    Z = {k: v.reshape(-1, 4) for k, v in Z.items()}
    for s in ("", "+shots"):
        if "abcd" + s in Z and "dcba" + s in Z:
            Z["both orders" + s] = (Z["abcd" + s] + Z["dcba" + s]) / 2
    n = len(next(iter(Z.values())))
    return Z, np.array([[esc[i][r] for r in R] for i in turns[:n]]), turns[:n]


def score(P, J, sid, rng):
    a, b = median(P), median(J)
    eff = np.array([0, 0, 1, 2])                            # Opus row: trivial and routine both run at low
    same, lift = (a == b), (eff[a] == eff[b])
    ids = {s: np.flatnonzero(sid == s) for s in np.unique(sid)}
    keys = list(ids)

    def ci(f):
        v = [f(np.concatenate([ids[keys[k]] for k in rng.integers(0, len(keys), len(keys))])) for _ in range(500)]
        return [float(x) for x in np.nanpercentile(v, [2.5, 97.5])]
    hard = lambda i: float("nan") if len(set(b[i] >= 2)) < 2 else auroc(b[i] >= 2, P[i, 2:].sum(1))
    al = np.arange(len(a))
    return {"rating": float(same.mean()), "rating_ci": ci(lambda i: same[i].mean()), "effort": float(lift.mean()),
            "effort_ci": ci(lambda i: lift[i].mean()), "auc_moderate_up": float(hard(al)), "auc_ci": ci(hard),
            "recall_moderate_up": float((a[b >= 2] >= 2).mean()), "false_moderate_up": float((a[b < 2] >= 2).mean()),
            "picks": [int((a == k).sum()) for k in range(4)]}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("dir", type=Path); ap.add_argument("got", type=Path); ap.add_argument("--fit", nargs=2, type=Path); ap.add_argument("--save")
    o = ap.parse_args()
    Z, J, turns = load(o.dir, o.got)
    sid, rng, b = np.array([t.split("#")[0] for t in turns]), np.random.default_rng(0), median(J)
    fit = load(*o.fit) if o.fit else None
    res = {"n": len(turns), "sessions": len(set(sid)), "jev_picks": [int((b == k).sum()) for k in range(4)],
           "always_routine": {"rating": float((b == 1).mean()), "effort": float((b <= 1).mean())}, "arms": {}}
    print(res)
    for v, z in Z.items():
        res["arms"][v] = {**score(soft(z), J, sid, rng), "letter_mass": float(np.exp(z).sum(1).mean()) if "both" not in v else None}
        if fit:
            w = fit_offset(fit[0][v], fit[1])
            res["arms"][v + " +offset"] = score(soft(z * np.exp(w[0]) + np.r_[0, w[1:]]), J, sid, rng)
        else:                                               # dev only: fit on half the sessions, score the other half, both ways
            fold, P = np.array([hash_ % 2 for hash_ in (int(s, 16) for s in sid)]), np.zeros_like(z)
            for k in (0, 1):
                w = fit_offset(z[fold != k], J[fold != k]); P[fold == k] = soft(z[fold == k] * np.exp(w[0]) + np.r_[0, w[1:]])
            res["arms"][v + " +offset"] = score(P, J, sid, rng)
    for v, r in res["arms"].items():
        print(f"{v:28s} rating {r['rating']:.3f} [{r['rating_ci'][0]:.2f},{r['rating_ci'][1]:.2f}] effort {r['effort']:.3f} AUC {r['auc_moderate_up']:.3f} "
              f"[{r['auc_ci'][0]:.2f},{r['auc_ci'][1]:.2f}] recall {r['recall_moderate_up']:.2f} false {r['false_moderate_up']:.2f} picks {r['picks']} mass {r.get('letter_mass')}")
    if o.save:
        json.dump(res, open(H / o.save, "w"), indent=1)
