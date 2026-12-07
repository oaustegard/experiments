"""ArguAna: classify each passage as point or reply with logistic regression on sparse text
features. Labels are the 'a'/'b' id suffix of training-prefixed passages only; validation-
prefixed passages are the held-out check; test-prefixed ids are never read."""
import re, json, numpy as np, scipy.sparse as sp
from sklearn.linear_model import LogisticRegression
from common import *
from arguana import split_head, CACHE
_t = re.compile(r"[a-z0-9']+")
def feats(t):
    h, body = split_head(t)
    w = _t.findall(t.lower())
    f = ["bias"]
    f += [f"w{i}={x}" for i, x in enumerate(w[:4])]
    f += [f"bg={a}_{b}" for a, b in zip(w[:6], w[1:7])]
    f += ["head" if h else "nohead", f"hl={min(len(h.split()), 30)//3}", f"len={min(len(w), 600)//50}"]
    if h:
        f += ["hq" if h.strip().endswith("?") else "hnq", "hdot" if h.strip()[-1:] in ".!" else "hnodot"]
        f += [f"h={x}" for x in set(_t.findall(h.lower()))]
    m = re.search(r"\s{2,}", t)
    f.append(f"gap={'none' if not m else min(len(t[:m.start()].split()), 60)//5}")
    f += [f"u={x}" for x in set(w)]
    return f
if __name__ == "__main__":
    corpus, queries, _ = load("arguana")
    m = json.load(open(CACHE / "arg2_ids.json")); rids, nd = m["rids"], m["nd"]
    text = [corpus[d]["text"] for d in rids[:nd]] + [queries[q] for q in rids[nd:]]
    V = Vocab(); X = V.fit_counts([feats(t) for t in text]); X.data[:] = 1
    keep = np.asarray(X.sum(0)).ravel() >= 3; X = X[:, keep]
    ids = rids[:nd]
    tr = np.array([i for i, d in enumerate(ids) if d.startswith("training")]); va = np.array([i for i, d in enumerate(ids) if d.startswith("validation")])
    y = np.array([d.endswith("b") for d in ids])
    for C in [0.1, 0.3, 1, 3]:
        clf = LogisticRegression(C=C, max_iter=2000).fit(X[tr], y[tr])
        print(C, "train", clf.score(X[tr], y[tr]), "val", clf.score(X[va], y[va]))
    clf = LogisticRegression(C=0.3, max_iter=2000).fit(X[tr], y[tr])
    lo = clf.decision_function(X)                    # log-odds of being a reply
    # training passages get cross-fitted log-odds so tuning does not see memorised labels
    from sklearn.model_selection import KFold
    for a, b in KFold(5, shuffle=True, random_state=0).split(tr):
        c2 = LogisticRegression(C=0.3, max_iter=2000).fit(X[tr[a]], y[tr[a]]); lo[tr[b]] = c2.decision_function(X[tr[b]])
    print("heading-only val acc", np.mean((~np.array([bool(split_head(text[i])[0]) for i in va])) == y[va]))
    print("crossfit train acc", np.mean((lo[tr] > 0) == y[tr]), "val acc", np.mean((lo[va] > 0) == y[va]))
    np.save(CACHE / "arg2_logodds.npy", lo.astype(np.float32))
