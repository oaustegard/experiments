"""Recall of needed lines against the fraction of text kept, per arm.

    python3 run/savings.py --labels out/labels_helium_test.jsonl --scores name=path ... --out results/savings.json

For every keep fraction f the top-f non-blank lines of each output are kept (the first and last line always are).
Reported: macro-average recall of needed lines, the share of characters kept, and the smallest f reaching recall
0.90 and 0.95 on average. Characters stand in for tokens (no tokenizer pass).
"""
import argparse, json, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load
from baselines import head_tail, bm25

ap = argparse.ArgumentParser(); ap.add_argument("--data", default="data/rg0.jsonl.gz"); ap.add_argument("--labels", required=True)
ap.add_argument("--scores", nargs="*", default=[]); ap.add_argument("--out", required=True); a = ap.parse_args()
S = {s["id"]: s for s in load(a.data)}
L = {r["id"]: r["needed"] for r in load(a.labels)}
arms = {}
for kv in a.scores:
    k, p = kv.split("=", 1); arms[k] = {r["id"]: r["scores"] for r in load(p)}
ids = [i for i in L if i in S and all(i in v for v in arms.values())]
rng = np.random.default_rng(0)
arms["bm25"] = {i: bm25(S[i]["query"], S[i]["lines"]) for i in ids}
arms["head_tail"] = {i: head_tail(len(S[i]["lines"])) for i in ids}
arms["random"] = {i: rng.random(len(S[i]["lines"])).tolist() for i in ids}
F = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0]
res = {}
for name, sc in arms.items():
    rec = {f: [] for f in F}; chars = {f: [] for f in F}
    for i in ids:
        s = S[i]; y = np.array(L[i]); lines = s["lines"]; v = np.array(sc[i], dtype=float)
        nb = [j for j, l in enumerate(lines) if l.strip()]
        if y.sum() == 0 or not nb:
            continue
        tot = sum(len(l) + 1 for l in lines)
        order = sorted(nb, key=lambda j: -v[j])
        for f in F:
            keep = set(order[:max(1, int(round(f * len(nb))))]) | {0, len(lines) - 1}
            rec[f].append(y[list(keep)].sum() / y.sum()); chars[f].append(sum(len(lines[j]) + 1 for j in keep) / tot)
    res[name] = {"n": len(rec[F[0]]), "recall": {f: round(float(np.mean(rec[f])), 3) for f in F}, "chars_kept": {f: round(float(np.mean(chars[f])), 3) for f in F}}
    for tgt in (0.9, 0.95):
        ok = [f for f in F if res[name]["recall"][f] >= tgt]
        res[name][f"f_for_recall_{tgt}"] = (ok[0], res[name]["chars_kept"][ok[0]]) if ok else None
Path(a.out).write_text(json.dumps(res, indent=1))
print("arm            recall@keep 10/30/50/70%        chars kept at f=.3/.5     f (chars kept) for recall .90   .95")
for n, r in res.items():
    rc = r["recall"]; ck = r["chars_kept"]
    print(f"{n:14s} {rc[0.1]:.2f} {rc[0.3]:.2f} {rc[0.5]:.2f} {rc[0.7]:.2f}            {ck[0.3]:.2f} {ck[0.5]:.2f}            {r['f_for_recall_0.9']}   {r['f_for_recall_0.95']}")
