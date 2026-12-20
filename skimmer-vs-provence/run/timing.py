"""CPU time per paragraph for Provence and the skimmer, run alone (4 threads each), on the first N items.

    python3 run/timing.py [--n 20]

Writes results/timing.json: median and mean seconds per paragraph and per question, and parameter counts.
"""
import argparse, json, sys, time
from pathlib import Path
import numpy as np, torch

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "run"))
from score import load_items, arm_provence, arm_skimmer

ap = argparse.ArgumentParser(); ap.add_argument("--n", type=int, default=20); a = ap.parse_args()
torch.set_num_threads(4)
items = load_items(a.n)
res = {}
for name, mk in (("skimmer", arm_skimmer), ("provence", arm_provence)):
    f = mk(); f(items[0])                                   # warm-up
    per_q, per_p = [], []
    for it in items:
        t0 = time.perf_counter(); f(it); dt = time.perf_counter() - t0
        per_q.append(dt); per_p.append(dt / len(it["paragraphs"]))
    res[name] = {"sec_per_paragraph_median": round(float(np.median(per_p)), 4),
                 "sec_per_question_median": round(float(np.median(per_q)), 4), "n_questions": len(items)}
res["provence"]["params_millions"] = 430                     # model card
res["skimmer"]["params_millions"] = 17                       # Ettin-17m
res["ratio_provence_over_skimmer"] = round(res["provence"]["sec_per_paragraph_median"] / res["skimmer"]["sec_per_paragraph_median"], 1)
res["cpu"] = "4 vCPU container, torch and onnxruntime at 4 threads, nothing else running"
(HERE / "results/timing.json").write_text(json.dumps(res, indent=1)); print(json.dumps(res, indent=1))
