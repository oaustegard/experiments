"""Shared data handling and metrics for the line skimmer."""
import gzip, hashlib, json
import numpy as np


def load(p):
    with gzip.open(p, "rt") if str(p).endswith(".gz") else open(p) as f:
        return [json.loads(l) for l in f]


def split_of(repo):
    """Split by repository so no repo's code or output style crosses train/test."""
    h = int(hashlib.sha1(repo.encode()).hexdigest()[:8], 16) % 100
    return "test" if h < 15 else "val" if h < 25 else "train"


def attach(samples, labels_path, key="needed"):
    """Replace s['y'] with judge labels where present; drop unlabelled samples."""
    L = {r["id"]: r[key] for r in load(labels_path)}
    out = []
    for s in samples:
        if s["id"] in L and len(L[s["id"]]) == len(s["lines"]):
            out.append({**s, "y": L[s["id"]]})
    return out


def roc_auc(y, s):
    y = np.asarray(y); s = np.asarray(s, dtype=float)
    pos, neg = y.sum(), len(y) - y.sum()
    if pos == 0 or neg == 0:
        return None
    order = s.argsort(kind="mergesort")
    ranks = np.empty(len(s)); ranks[order] = np.arange(1, len(s) + 1)
    # average ranks over ties
    for v in np.unique(s):
        m = s == v
        if m.sum() > 1:
            ranks[m] = ranks[m].mean()
    return float((ranks[y == 1].sum() - pos * (pos + 1) / 2) / (pos * neg))


def evaluate(samples, scores, keep=(0.3, 0.5)):
    """samples carry 'lines' and 'y'; scores is a list of per-line score lists.
    Blank lines are excluded from every metric (they are trivially negative)."""
    aucs, ys, ss, rec = [], [], [], {k: [] for k in keep}
    for s, sc in zip(samples, scores):
        idx = [i for i, l in enumerate(s["lines"]) if l.strip()]
        y = np.array([s["y"][i] for i in idx]); v = np.array([sc[i] for i in idx], dtype=float)
        ys.append(y); ss.append(v)
        a = roc_auc(y, v)
        if a is not None:
            aucs.append(a)
        if y.sum():
            for k in keep:
                n = max(1, int(round(k * len(idx))))
                top = np.argsort(-v, kind="mergesort")[:n]
                rec[k].append(y[top].sum() / y.sum())
    return {"macro_auc": float(np.mean(aucs)), "n_outputs_auc": len(aucs),
            "pooled_auc": roc_auc(np.concatenate(ys), np.concatenate(ss)),
            **{f"recall@keep{int(k*100)}": float(np.mean(r)) for k, r in rec.items()}}


def bootstrap_diff(samples, sa, sb, n=1000, seed=0):
    """Paired bootstrap over outputs of macro-AUC(a) - macro-AUC(b)."""
    rng = np.random.default_rng(seed)
    d = []
    for s, a, b in zip(samples, sa, sb):
        idx = [i for i, l in enumerate(s["lines"]) if l.strip()]
        y = [s["y"][i] for i in idx]
        x, z = roc_auc(y, [a[i] for i in idx]), roc_auc(y, [b[i] for i in idx])
        if x is not None:
            d.append(x - z)
    d = np.array(d)
    bs = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(n)]
    return float(d.mean()), float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))
