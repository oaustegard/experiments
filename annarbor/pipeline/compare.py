"""How well the aerial photographs give the wall colours of houses, measured against street photographs of the same houses.

  python3 compare.py       results/colours.json

Street colours come from street.py, before the calming for the page; aerial colours from the single readings in work/light.npz, straight down and angled apart. The difference is CIE76 in Lab after taking out the median offset between
the two sources; `shuffled` pairs each house with the aerial colour of another one."""
import json, pickle, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import numpy as np, shapely
from common import *
from street import SEEN, lab, paint
def houses():
    B = [(b["id"], b["poly"]) for p in sorted((WORK / "cells").glob("*.pkl")) if p.stem.count("_") == 1 for b in pickle.load(open(p, "rb"))["bld"]]; T = shapely.STRtree([g for _, g in B]); D = json.load(open(SEEN / "read.json"))
    for i, _, _, lot in pickle.load(open(SEEN / "lots.pkl", "rb")).values():
        k = max(((B[q][1].intersection(lot).area, q) for q in T.query(lot, "intersects")), default=None)
        if i in D and D[i]["clear"] >= .7 and paint(D[i]["paint_hex"]) is not None and k and k[0] > .6 * B[k[1]][1].area and B[k[1]][1].area > 40: yield B[k[1]][0], D[i]["material"], paint(D[i]["paint_hex"])
def score(A, S, rng):
    A, S = lab(np.array(A)), lab(np.array(S)); d = lambda a: float(np.median(np.linalg.norm(a - S - np.median(a - S, 0), axis=1)))
    return dict(houses=len(A), correlation=[round(float(np.corrcoef(A[:, k], S[:, k])[0, 1]), 2) for k in range(3)], difference=round(d(A), 1), shuffled=round(float(np.median([d(A[rng.permutation(len(A))]) for _ in range(99)])), 1))
if __name__ == "__main__":
    L = np.load(WORK / "light.npz", allow_pickle=True); at = {i: n for n, i in enumerate(L["ids"])}; slant = np.array(["-" in str(y) for y in L["years"]])[L["Y"]]; H = [h for h in houses() if h[1] != "brick_below"]; out = {}; order = np.argsort(L["H"], kind="stable"); first = np.searchsorted(L["H"][order], np.arange(len(at) + 1))
    for name, want in (("straight_down", False), ("angled", True)):
        A, S, M = [], [], []
        for i, m, s in H:
            if i not in at: continue
            q = order[first[at[i]]:first[at[i] + 1]]; q = q[slant[q] == want]
            if len(q): v = L["v"][q]; A.append(np.exp((L["own"][q] * v[:, None]).sum(0) / v.sum())); S.append(s); M.append(m)
        out[name] = score(A, S, np.random.default_rng(0))
        if not want: M = np.array(M); out["median_lab"] = {m: dict(houses=int((M == m).sum()), street=np.median(lab(np.array(S))[M == m], 0).round(0).tolist(), aerial=np.median(lab(np.array(A))[M == m], 0).round(0).tolist()) for m in ("boards", "brick")}
    r = Path(__file__).resolve().parents[1] / "results"; r.mkdir(exist_ok=True); (r / "colours.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out))
