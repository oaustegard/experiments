"""Paired bootstrap contrasts of macro AUC between score files: python3 run/contrasts.py out.json A=pathA B=pathB ..."""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, bootstrap_diff
S = {s["id"]: s for s in load("data/rg0.jsonl.gz")}
L = {r["id"]: r["needed"] for r in load("out/labels_helium_test.jsonl")}
def sc(p): return {r["id"]: r["scores"] for r in load(p)}
res = {}
pairs = [a.split("=", 1) for a in sys.argv[2:]]
for k in range(0, len(pairs) - 1, 2):
    (na, pa), (nb, pb) = pairs[k], pairs[k + 1]
    A, B = sc(pa), sc(pb)
    ids = [i for i in L if i in A and i in B]
    T = [{**S[i], "y": L[i]} for i in ids]
    d = bootstrap_diff(T, [A[i] for i in ids], [B[i] for i in ids])
    res[f"{na} - {nb}"] = {"diff": round(d[0], 4), "ci95": [round(d[1], 4), round(d[2], 4)], "n": len(ids)}
    print(f"{na} - {nb}: {d[0]:+.3f} [{d[1]:+.3f}, {d[2]:+.3f}]  n={len(ids)}")
Path(sys.argv[1]).write_text(json.dumps(res, indent=1))
