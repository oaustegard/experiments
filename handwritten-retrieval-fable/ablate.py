"""What the external resource buys: refit the fusion with only the views computed from the
target corpus (no PubMed-derived view) and score it. Weights are fit on train as before."""
import json, numpy as np
from common import *
from fuse import Data, fast_ndcg, combine, ascend
from final_sn import test_eval

out = {}
for name in ("scifact", "nfcorpus"):
    D = Data(name)
    names = [k for k in D.raw if "pm" not in k]
    r, G = D.gains("train"); rs = D.rows("test")
    w, best = ascend(D, r, G, names, init={"bm25": 1.0})
    e = {"views": names, "train": round(best, 2)}
    if "dev" in D.qrels:
        rd, Gd = D.gains("dev"); e["dev"] = round(fast_ndcg(D.mask(combine(D.Z, w, rd), rd), Gd), 2)
    else:
        rng = np.random.RandomState(0); perm = rng.permutation(len(r)); folds = np.array_split(perm, 5); cv = []
        for f in folds:
            tr = np.setdiff1d(perm, f)
            wf, _ = ascend(D, r[tr], G[tr], names, init={"bm25": 1.0}, rounds=2)
            cv.append(fast_ndcg(D.mask(combine(D.Z, wf, r[f]), r[f]), G[f]))
        e["cv"] = round(float(np.average(cv, weights=[len(f) for f in folds])), 2)
    e["test"] = round(test_eval(D, combine(D.Z, w, rs), rs)[0], 2)
    e["weights"] = {k: v for k, v in w.items() if v}
    out[name] = e
    print(name, e, flush=True)
save_json("ablation_no_external.json", out)
