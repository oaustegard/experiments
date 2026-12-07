"""Run one slice of the fusion grid over cache.npz. Usage: fuse.py OUT.json CONFIG [CONFIG ...]
CONFIG = method:bm25arm:weight[:topk], method in {shimmer, bm25, z, rrf, minmax}. weight = BM25 share (0..1).
z/minmax normalise each arm per query over its top-k docs (k=0 means all docs); docs outside an arm's top-k get that arm's floor.
Writes per-query mrr10 and hit5 for each config."""
import json, sys
from pathlib import Path
import numpy as np
C = np.load(Path(__file__).resolve().parent / "cache.npz")
T = C["target"]

def norm(S, how, k):
    S = S.astype(np.float64)
    if k:
        thr = -np.sort(-S, axis=1)[:, k - 1:k]
        mask = S >= thr
    else:
        mask = np.ones_like(S, bool)
    M = np.where(mask, S, np.nan)
    if how == "z":
        mu, sd = np.nanmean(M, 1, keepdims=True), np.nanstd(M, 1, keepdims=True) + 1e-9
        Z = (S - mu) / sd
    else:
        lo, hi = np.nanmin(M, 1, keepdims=True), np.nanmax(M, 1, keepdims=True)
        Z = (S - lo) / (hi - lo + 1e-9)
    floor = np.nanmin(np.where(mask, Z, np.nan), 1, keepdims=True)
    return np.where(mask, Z, floor)

def rrf(S, k=60):
    r = np.argsort(np.argsort(-S, 1), 1) + 1
    return 1.0 / (k + r)

def score(cfg):
    p = cfg.split(":"); meth, arm, w = p[0], p[1], float(p[2]); k = int(p[3]) if len(p) > 3 else 0
    A, B = C["shimmer"], C[arm]
    if meth == "shimmer": F = A
    elif meth == "bm25": F = B
    elif meth == "rrf": F = (1 - w) * rrf(A) + w * rrf(B)
    else: F = (1 - w) * norm(A, meth, k) + w * norm(B, meth, k)
    st = F[np.arange(len(T)), T][:, None]
    rank = 1 + (F > st).sum(1)
    rank = np.where(st[:, 0] > (F.min(1) if meth in ("shimmer", "bm25") else -np.inf), rank, 10**9)
    return {"mrr10": np.where(rank <= 10, 1 / rank, 0).round(5).tolist(), "hit5": (rank <= 5).astype(int).tolist()}

out = {c: score(c) for c in sys.argv[2:]}
json.dump(out, open(sys.argv[1], "w"))
ty = C["types"]
for c, r in out.items():
    m = np.array(r["mrr10"]); print(c, "all %.3f" % m.mean(), " ".join("%s %.3f" % (t, m[ty == t].mean()) for t in ("nav", "free", "reworded")))
