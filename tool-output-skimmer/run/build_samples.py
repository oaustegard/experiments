"""Pick the demo page's sample outputs by rule (not by how well the model does) -> web/samples.json.

OpenHands test split (labels by Helium): the first pytest run, grep run and file view with 3+ needed lines and
30 to 90 lines, by test-set order. Claude Code (CC-Bench): the first shell-command output and the first
file-edit confirmation of the same size. Each sample carries the judge's needed-line labels.
"""
import json, re, sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load, roc_auc

def pick(data, labels, scores, rules):
    S = {s["id"]: s for s in load(data)}; Y = {r["id"]: r["needed"] for r in load(labels)}
    Z = {r["id"]: r["scores"] for r in load(scores)}
    out = []
    for title, src, test in rules:
        for i in Y:
            s = S[i]
            if 3 <= sum(Y[i]) and 30 <= len(s["lines"]) <= 90 and test(s) and i in Z:
                idx = [k for k, l in enumerate(s["lines"]) if l.strip()]
                a = roc_auc([Y[i][k] for k in idx], [Z[i][k] for k in idx])
                out.append({"id": i, "title": title, "source": src, "query": s["query"][-900:], "lines": s["lines"], "needed": Y[i]})
                print(f"{title:42s} {len(s['lines']):3d} lines, {sum(Y[i])} needed, model AUC {a:.2f}")
                break
    return out

tail = lambda s: s["query"][-400:]
samples = pick("data/rg0.jsonl.gz", "out/labels_helium_test.jsonl", "out/kaggle3/out/hall_17m_w512/test_scores.jsonl.gz", [
    ("Test run (pytest)", "OpenHands run, held-out repository", lambda s: s["tool"] == "execute_bash" and "pytest" in tail(s)),
    ("Search (grep)", "OpenHands run, held-out repository", lambda s: s["tool"] == "execute_bash" and "grep" in tail(s)),
    ("File view", "OpenHands run, held-out repository", lambda s: s["tool"] == "str_replace_editor"),
])
samples += pick("data/ccbench.jsonl.gz", "out/labels_cc150.jsonl", "out/cc_scores_hall17_w512.jsonl.gz", [
    ("Shell command (Claude Code)", "Claude Code session by another model (CC-Bench)", lambda s: "Bash" in tail(s) or "$ " in tail(s)),
    ("File edit confirmation (Claude Code)", "Claude Code session by another model (CC-Bench); the model is weak here", lambda s: "has been updated" in s["lines"][0]),
])
Path("web/samples.json").write_text(json.dumps(samples))
print(len(samples), "samples,", round(Path("web/samples.json").stat().st_size / 1e3), "KB")
