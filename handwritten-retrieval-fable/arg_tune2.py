import json, numpy as np
from arguana import *
G = Arg()
st = json.load(open(CACHE/"arg2_tuned.json")); w, kw = st["w"], st["kw"]
best = pair_score(G.score_matrix(w, **kw), G.TR)[0]
for rnd in range(2):
    for n in list(G.Z):
        cur = w.get(n, 0)
        grid = sorted({0, cur*0.5, cur*0.75, cur*1.33, cur*2, 0.1, 0.15}) if n != "refnext" else [0, 1, 2, 4, 8]
        for g in grid:
            if g == cur: continue
            w2 = dict(w); w2[n] = g
            s = pair_score(G.score_matrix(w2, **kw), G.TR)[0]
            if s > best + 1e-4: best, w = s, w2
        print(rnd, n, round(best, 2), w, flush=True)
    for T in [1, 1.25, 1.5, 2, 2.5, 3]:
        for pen in [10, 20, 40]:
            for it in [30, 100]:
                k2 = dict(T=T, pen=pen, iters=it)
                s = pair_score(G.score_matrix(w, **k2), G.TR)[0]
                if s > best + 1e-4: best, kw = s, k2
    print(rnd, kw, round(best, 2), "VA", pair_score(G.score_matrix(w, **kw), G.VA), flush=True)
json.dump({"w": w, "kw": kw, "train": best, "val": pair_score(G.score_matrix(w, **kw), G.VA)}, open(CACHE/"arg2_tuned2.json", "w"))
