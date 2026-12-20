"""Agreement between judges, in one file: python3 run/label_agreement.py  -> results/label_agreement.json"""
import json
from pathlib import Path
import numpy as np
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load

def lab(p): return {r["id"]: np.array(r["needed"]) for r in load(p)}
def f1(A, B):
    tp = fp = fn = 0
    for i in A:
        if i in B:
            a, b = A[i], B[i]; tp += int((a & b).sum()); fp += int((a & (1 - b)).sum()); fn += int(((1 - a) & b).sum())
    return round(2 * tp / (2 * tp + fp + fn), 3), round(tp / (tp + fp), 3), round(tp / (tp + fn), 3)
H, Lt = lab("out/labels_helium_test.jsonl"), lab("out/labels_lite_test.jsonl")
H7, L7 = lab("out/labels_helium_train700.jsonl"), lab("out/labels_lite_train700.jsonl")
H76, SO = lab("out/labels_helium76.jsonl"), lab("out/labels_sonnet76.jsonl")
res = {}
for name, (A, B) in {"lite_vs_helium_test400": (Lt, H), "lite_vs_helium_train700": (L7, H7), "helium_vs_sonnet_76": (H76, SO)}.items():
    f, p, r = f1(A, B); res[name] = {"f1": f, "precision_of_first": p, "recall_of_first": r, "n": len([i for i in A if i in B])}
res["pos_rate"] = {"helium_test": round(float(np.mean([v.mean() for v in H.values()])), 3), "lite_test": round(float(np.mean([v.mean() for v in Lt.values()])), 3)}
res["outputs_with_no_needed_line"] = {"helium_test": round(float(np.mean([v.sum() == 0 for v in H.values()])), 3), "lite_test": round(float(np.mean([v.sum() == 0 for v in Lt.values()])), 3)}
Path("results/label_agreement.json").write_text(json.dumps(res, indent=1)); print(json.dumps(res, indent=1))
