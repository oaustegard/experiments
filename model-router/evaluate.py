#!/usr/bin/env python3
"""Score every arm once on the held-out period (turns from SPLIT_AT on) -> results/test.json and a table.

Training labels are Opus's hindsight labels on the training period; gold on the test period is the label
both judges gave. Intervals are 95% bootstrap over test turns; "vs jev" is a paired bootstrap of exact match.
"""
import glob, json, sys
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from common import HERE, TIERS, EFFORTS, load, gold, is_test, auroc, boot_ci
from feats import matrix
from nonneural import Router, labels

LV = {"tier": TIERS, "effort": EFFORTS}
T = [t for t in load() if t.get("opus")]
tr = [t for t in T if not is_test(t)]
te = [t for t in T if is_test(t)]
ix = {t["id"]: i for i, t in enumerate(te)}


def lr(C=0.05):
    return make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000))


def fit_dense(groups, train=tr, C=0.05):
    out = {}
    X, Xt = matrix(train, groups), matrix(te, groups)
    for f, lv in LV.items():
        y = np.array([lv.index(t["opus"][f]) for t in train])
        m = lr(C).fit(X, y)
        P = np.zeros((len(te), 4)); P[:, m.classes_] = m.predict_proba(Xt)
        out[f] = P
    return out


def jev_raw():
    e = np.array([[t["jev"]["effort"][k] for k in ("low", "high", "xhigh")] for t in te])
    return {"tier": np.array([[t["jev"]["tier"][k] for k in TIERS] for t in te]),
            "effort": np.stack([e[:, 0], np.zeros(len(te)), e[:, 1], e[:, 2]], 1)}


def advisor_rule(P, theta=0.75):
    """model_advisor.floor_tier: the strongest tier with P(that tier or above) >= theta."""
    out = np.zeros_like(P)
    for i, p in enumerate(P):
        k = max(j for j in range(4) if p[j:].sum() >= theta)
        out[i, k] = 1
    return out


def ettin(tag):
    """Raw spike outputs at its best validation epoch, and a calibrator over them fit on the validation fifth."""
    files = sorted(glob.glob(str(HERE / "out" / f"ettin_{tag}_e*.json")), key=lambda p: int(p.rsplit("_e", 1)[1][:-5]))
    if not files:
        return {}
    runs = [json.load(open(p)) for p in files]
    r = min(runs, key=lambda x: x["val_tier_ce"])      # the epoch with the lowest validation loss, not the last
    print(f"ettin {tag}: epoch {r['epoch']} of {len(runs)}, val tier CE {r['val_tier_ce']:.3f}")
    def table(rows):
        d = {}
        for x in rows:
            d.setdefault(x["id"], {})[x["q"]] = x["p"]
        return d
    val, tst = table(r["val"]), table(r["test"])
    raw = {f: np.array([tst[t["id"]][f] for t in te]) for f in LV}
    byid = {t["id"]: t for t in tr}
    vt = [byid[i] for i in val]
    feat = lambda d, t: sum((d[t["id"]][q] for q in ("tier", "effort", "kind", "jev_tier", "jev_effort")), [])
    Xv, Xt = np.array([feat(val, t) for t in vt]), np.array([feat(tst, t) for t in te])
    cal, both = {}, {}
    Jv, Jt = matrix(vt, "J"), matrix(te, "J")
    for f, lv in LV.items():
        y = np.array([lv.index(t["opus"][f]) for t in vt])
        for name, A, B, dst in (("cal", Xv, Xt, cal), ("both", np.hstack([Xv, Jv]), np.hstack([Xt, Jt]), both)):
            m = lr(0.05).fit(A, y)
            P = np.zeros((len(te), 4)); P[:, m.classes_] = m.predict_proba(B)
            dst[f] = P
    # the same calibrator over Jev alone, fit on the same validation fifth: the like-for-like comparison
    jv = {}
    for f, lv in LV.items():
        y = np.array([lv.index(t["opus"][f]) for t in vt])
        m = lr(0.05).fit(Jv, y)
        P = np.zeros((len(te), 4)); P[:, m.classes_] = m.predict_proba(Jt)
        jv[f] = P
    return {f"ettin spike ({tag})": raw, f"ettin spike + calibrator ({tag})": cal,
            f"ettin + jev, calibrated on val ({tag})": both, "jev + calibrator, fit on val only": jv}


def haiku():
    """Haiku 5.5 reading the prompt alone: its pick, and the same picks through a calibrator fit on the validation fifth."""
    p = HERE / "data" / "haiku_fore.jsonl"
    if not p.exists():
        return {}
    H = {r["id"]: r for r in map(json.loads, open(p)) if r["tier"]}
    if any(t["id"] not in H for t in te):
        print("haiku arm skipped:", sum(t["id"] not in H for t in te), "test turns without an answer")
        return {}
    one = lambda t: np.eye(4)[TIERS.index(H[t["id"]]["tier"])].tolist() + np.eye(4)[EFFORTS.index(H[t["id"]]["effort"])].tolist()
    raw = {"tier": np.array([one(t)[:4] for t in te]), "effort": np.array([one(t)[4:] for t in te])}
    vt = [t for t in tr if t["id"] in H]
    Xv, Xt = np.array([one(t) for t in vt]), np.array([one(t) for t in te])
    cal = {}
    for f, lv in LV.items():
        m = lr(0.3).fit(Xv, [lv.index(t["opus"][f]) for t in vt])
        P = np.zeros((len(te), 4)); P[:, m.classes_] = m.predict_proba(Xt)
        cal[f] = P
    return {"haiku 5.5, top pick": raw, "haiku 5.5 + calibrator, fit on val": cal}


arms = {}
n = len(tr)
arms["prior (most common label)"] = {f: np.tile(np.bincount([lv.index(t["opus"][f]) for t in tr], minlength=4) / n, (len(te), 1))
                                     for f, lv in LV.items()}
arms["jev, top pick (incumbent read)"] = jev_raw()
arms["jev, advisor rule (P>=0.75)"] = {"tier": advisor_rule(jev_raw()["tier"])}
arms["jev + calibrator"] = fit_dense("J")
arms["jev + calibrator + session history"] = fit_dense("JH")
arms["non-neural: counts and lexicons"] = fit_dense("D")
r = Router(0.3, 2.0).fit(tr, labels(tr))
arms["non-neural: + word and char n-grams"] = {k: v for k, v in r.predict_proba(te).items() if k in LV}
arms.update(haiku())
for tag in sorted({p.split("ettin_")[1].rsplit("_e", 1)[0] for p in glob.glob(str(HERE / "out" / "ettin_*_e*.json"))}):
    arms.update(ettin(tag))

res = {"n_test": len(te), "n_train": len(tr), "arms": {}}
ref = {}
for name, P in arms.items():
    row = {}
    for f, lv in LV.items():
        if f not in P:
            continue
        g = [gold(t, f) for t in te]
        k = np.array([i for i, v in enumerate(g) if v is not None])
        y = np.array([lv.index(g[i]) for i in k]); p = P[f][k]; pick = p.argmax(1)
        hit = (pick == y).astype(float)
        row[f] = {"n": len(k), "exact": hit.mean(), "exact_ci": boot_ci(lambda s: hit[s].mean(), len(k)),
                  "under": (pick < y).mean(), "over": (pick > y).mean(), "within1": (abs(pick - y) <= 1).mean()}
        pp = np.clip(p / p.sum(1, keepdims=True), 1e-6, 1)
        oh = np.eye(4)[y]
        row[f]["nll"] = float(-np.log(pp[np.arange(len(y)), y]).mean())
        row[f]["rps"] = float(((pp.cumsum(1) - oh.cumsum(1))[:, :-1] ** 2).sum(1).mean())
        conf = pp.max(1); bins = np.minimum((conf * 10).astype(int), 9)
        row[f]["ece"] = float(sum(abs(hit[bins == b].mean() - conf[bins == b].mean()) * (bins == b).mean()
                                  for b in range(10) if (bins == b).any()))
        for cut in (1, 2):
            if np.ptp(p[:, cut:].sum(1)) > 0:
                s = p[:, cut:].sum(1)
                row[f][f"auc_ge_{lv[cut]}"] = auroc(y >= cut, s)
                row[f][f"auc_ge_{lv[cut]}_ci"] = boot_ci(lambda b: auroc(y[b] >= cut, s[b]), len(k))
        if name.startswith("jev, top"):
            ref[f] = hit
        elif f in ref:
            d = hit - ref[f]
            row[f]["exact_minus_jev"] = d.mean(); row[f]["exact_minus_jev_ci"] = boot_ci(lambda s: d[s].mean(), len(k))
    res["arms"][name] = row

(HERE / "results").mkdir(exist_ok=True)
json.dump(res, open(HERE / "results" / "test.json", "w"), indent=1, default=float)
fmt = lambda v: "  -  " if v is None else f"{v:.3f}"
for f, lv in LV.items():
    print(f"\n{f} (gold n = {next(iter(res['arms'].values()))[f]['n']})")
    print(f"{'arm':46s} exact  [95% CI]        under  over   auc>={lv[2]:5s} auc>={lv[1]:6s} exact-jev [95% CI]          nll    rps    ece")
    for name, row in res["arms"].items():
        if f not in row:
            continue
        x = row[f]
        d = f"{x['exact_minus_jev']:+.3f} [{x['exact_minus_jev_ci'][0]:+.3f},{x['exact_minus_jev_ci'][1]:+.3f}]" if "exact_minus_jev" in x else ""
        print(f"{name:46s} {x['exact']:.3f}  [{x['exact_ci'][0]:.3f},{x['exact_ci'][1]:.3f}]  {x['under']:.3f}  {x['over']:.3f}  "
              f"{fmt(x.get('auc_ge_' + lv[2]))}      {fmt(x.get('auc_ge_' + lv[1]))}       {d:27s} {x['nll']:.3f}  {x['rps']:.3f}  {x['ece']:.3f}")

# ---- the effort-escalator's decision: raise this turn above the default, yes or no ----
E = lambda ts: np.array([[t["jev"]["effort"][x] for x in ("low", "high", "xhigh")] for t in ts])
g = [gold(t, "effort") for t in te]
k = np.array([i for i, v in enumerate(g) if v is not None])
y = np.array([EFFORTS.index(g[i]) >= 2 for i in k])
Et = E(te)
m = lr(0.05).fit(E(tr), [EFFORTS.index(t["opus"]["effort"]) >= 2 for t in tr])
cal = m.predict_proba(Et)[:, 1]
rules = {"escalator rule: top level is not low and has p >= 0.8": (Et.argmax(1) != 0) & (Et.max(1) >= 0.8),
         "P(high) + P(xhigh) >= 0.8": Et[:, 1:].sum(1) >= 0.8, "P(high) + P(xhigh) >= 0.5": Et[:, 1:].sum(1) >= 0.5,
         "calibrated P(needs high) >= 0.7": cal >= 0.7, "calibrated P(needs high) >= 0.6": cal >= 0.6,
         "calibrated P(needs high) >= 0.5": cal >= 0.5}
res["escalate"] = {"n": len(k), "base_rate": float(y.mean()), "rules": {}}
print(f"\nraise effort? gold = both judges say high or xhigh; n = {len(k)}, base rate {y.mean():.3f}")
for name, fire in rules.items():
    f = fire[k]; tp = int((f & y).sum())
    res["escalate"]["rules"][name] = {"fires": float(f.mean()), "precision": tp / max(1, int(f.sum())), "recall": tp / int(y.sum())}
    print(f"{name:56s} fires {f.mean():.3f}  precision {tp / max(1, f.sum()):.3f}  recall {tp / y.sum():.3f}")
res["escalate"]["calibrator"] = {"coef": m[-1].coef_[0].tolist(), "intercept": float(m[-1].intercept_[0]),
                                 "mean": m[0].mean_.tolist(), "scale": m[0].scale_.tolist(), "features": ["low", "high", "xhigh"]}
json.dump(res, open(HERE / "results" / "test.json", "w"), indent=1, default=float)
