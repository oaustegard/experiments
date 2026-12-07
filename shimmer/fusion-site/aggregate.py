"""Pool results/slice_*.json. Pick the best fusion config per family on even-numbered sample docs (tune), report it on
odd-numbered docs (held out) against stock Shimmer, per query type, with paired bootstrap 95% CIs over docs."""
import glob, json
import numpy as np
C = np.load("cache.npz"); ty, qid = C["types"], C["qid"]
idx = np.array([int(q.split("-")[1]) for q in qid]); tune, test = idx % 2 == 0, idx % 2 == 1
R = {}
for f in sorted(glob.glob("results/slice_*.json")):
    R.update(json.load(open(f)))
M = {c: np.array(v["mrr10"]) for c, v in R.items()}
base = M["shimmer:bm25:0"]
rng = np.random.default_rng(0)

def ci(d, sel):
    docs = np.unique(idx[sel]); g = {k: np.flatnonzero(sel & (idx == k)) for k in docs}
    bs = [np.mean(np.concatenate([d[g[k]] for k in rng.choice(docs, len(docs))])) for _ in range(2000)]
    return d[sel].mean(), *np.percentile(bs, [2.5, 97.5])

fams = {"z": "z:", "minmax": "minmax:", "rrf": "rrf:", "bm25 alone": "bm25:"}
print(f"{len(M)} configs pooled\n")
print("| family | config picked on tune half | held-out all | nav | free | reworded | Δ all vs Shimmer [95% CI] | Δ nav [95% CI] |")
print("|---|---|---|---|---|---|---|---|")
row = lambda name, c, m: print(f"| {name} | `{c}` | {m[test].mean():.3f} | " + " | ".join(f"{m[test & (ty == t)].mean():.3f}" for t in ("nav", "free", "reworded"))
    + " | %+.3f [%+.3f, %+.3f] | %+.3f [%+.3f, %+.3f] |" % (*ci(m - base, test), *ci(m - base, test & (ty == "nav"))))
row("Shimmer (deployed)", "shimmer:bm25:0", base)
for name, pre in fams.items():
    cs = [c for c in M if c.startswith(pre)]
    best = max(cs, key=lambda c: M[c][tune].mean())
    row(name, best, M[best])
bestnav = max((c for c in M if c.split(":")[0] in ("z", "minmax", "rrf")), key=lambda c: M[c][tune & (ty == "nav")].mean())
row("best for nav (tuned on nav)", bestnav, M[bestnav])
print("\nOracle (best config chosen on ALL queries, optimistic):", max(M, key=lambda c: M[c].mean()), "%.3f" % max(m.mean() for m in M.values()))
