"""ArguAna ideas that did not help, re-measured on training- and validation-prefixed pairs and
written to results/arguana_negatives.json. Needs the caches from arguana.py, arg_snn.py, arg_cls.py."""
import json, numpy as np
from arguana import *
from common import save_json
G = Arg()
st = json.load(open(CACHE / "arg2_tuned2.json")); w, kw = st["w"], st["kw"]
def both(F): return {"train_pairs": round(pair_score(F, G.TR)[0], 2), "val_pairs": round(pair_score(F, G.VA)[0], 2)}
F0 = G.score_matrix(w, **kw)
out = {"final_config": both(F0)}
# 1. shared-nearest-neighbour "same debate" view
z = np.load(CACHE / "arg2_snn.npz")
for k in z.files:
    G.Z[k] = zrow(z[k])
    w2 = dict(w); w2[k] = 0.25
    out[f"plus_{k}_weight_0.25"] = both(G.score_matrix(w2, **kw))
    del G.Z[k]
# 2. consensus of per-view matchings
per = {v: G.score_matrix({v: 1.0, "head": 0.25}, T=1.0, pen=40, iters=50) for v in ("cos", "char", "lsa", "bm25")}
med = np.median(np.stack([per[v][:, G.B] for v in per]), axis=0)
F = F0.copy(); F[:, G.B] += 0.25 * med
out["plus_median_of_per_view_matchings_0.25"] = both(F)
# 3. softer handling of passages that look like points (smaller penalty)
for pen in (6, 10):
    k2 = dict(kw); k2["pen"] = pen
    out[f"point_penalty_{pen}"] = both(G.score_matrix(w, **k2))
# 4. matching temperature
for T in (0.5, 3.0):
    k2 = dict(kw); k2["T"] = T
    out[f"temperature_{T}"] = both(G.score_matrix(w, **k2))
# 5. logistic point/reply classifier vs the heading rule (validation-prefixed passages)
lo = np.load(CACHE / "arg2_logodds.npy")[: G.nd]
va = np.array([i for i, d in enumerate(G.dids) if d.startswith("validation")]); y = np.array([d.endswith("b") for d in G.dids])
out["reply_classifier_val_acc_pct"] = round(100 * float(((lo[va] > 0) == y[va]).mean()), 2)
out["heading_rule_val_acc_pct"] = round(100 * float((G.isb[va] == y[va]).mean()), 2)
save_json("arguana_negatives.json", out)
print(json.dumps(out, indent=1))
