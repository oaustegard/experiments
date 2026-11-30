"""Score the reader job's pulled outputs for arm 2 (ARC) or arm 3 (FictionalQA).

    python3 reader_score.py --arm 2 --dir pulled/arm2            # results/arm2.json
    python3 reader_score.py --arm 3 --dir pulled/arm3 --embedder leaf-mt   # results/arm3_reader.json

`--dir` holds what `kaggle_job.py pull` fetched: <model>__<condition>.npy answer-letter logits and
<model>__meta.json. Comparisons are paired bootstraps over questions (PLAN.md).
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np

from common import HEADLINE_RUN, RESULTS, ROOT, credit, gate_logits, load_arc, paired_bootstrap, save_json

PAPER_CLOSED = {"Qwen3-0.6B-Base": 0.754, "Qwen3.5-0.8B-Base": 0.808, "SmolLM2-360M": 0.262}


def load_dir(d: Path) -> dict[str, dict[str, np.ndarray]]:
    out: dict[str, dict[str, np.ndarray]] = {}
    for f in sorted(d.glob("*__*.npy")):
        model, cond = f.stem.split("__", 1)
        out.setdefault(model, {})[cond] = np.load(f, allow_pickle=False)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", type=int, required=True, choices=[2, 3])
    ap.add_argument("--dir", type=Path, required=True)
    ap.add_argument("--embedder", default="leaf-mt")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    data = load_dir(a.dir)
    status = json.loads((a.dir / "status.json").read_text()) if (a.dir / "status.json").exists() else {}
    rep = {"arm": a.arm, "status": status, "models": {}}
    credits = {}
    if a.arm == 2:
        _, _, y, subset = load_arc("test")
        table = credit(gate_logits(HEADLINE_RUN, "test"), y)
    else:
        sample = json.loads((ROOT / "arm3" / "sample.json").read_text())
        y = np.array([q["answer"] for q in sample["questions"]])
        solver = np.load(RESULTS / f"arm3_{a.embedder}_credit.npz")
    for model, conds in data.items():
        n = len(next(iter(conds.values())))
        yy = y[:n]
        cr = {c: credit(v, yy) for c, v in conds.items()}
        row = {"n": n, "accuracy": {c: float(v.mean()) for c, v in cr.items()},
               "prediction_share_by_letter": {c: np.bincount(v.argmax(1), minlength=4).astype(float).tolist() for c, v in conds.items()}}
        meta = a.dir / f"{model}__meta.json"
        if meta.exists():
            m = json.loads(meta.read_text())
            row["mean_prompt_tokens"] = {c: v["mean_prompt_tokens"] for c, v in m["conditions"].items()}
            row["letter_tokens"] = m["letter_tokens"]
        paired = {}
        if a.arm == 2:
            row["paper_closed"] = PAPER_CLOSED.get(model)
            row["closed_gate_within_5_points"] = (abs(row["accuracy"]["closed"] - PAPER_CLOSED[model]) <= 0.05
                                                  if model in PAPER_CLOSED and n == len(y) else None)
            for c in cr:
                if c != "closed":
                    paired[f"{c}_minus_closed"] = paired_bootstrap(cr[c], cr["closed"])
                paired[f"{c}_minus_table"] = paired_bootstrap(cr[c], table[:n])
            if "random" in cr:
                for c in ("facts_opt", "facts_q", "facts_bm25"):
                    if c in cr:
                        paired[f"{c}_minus_random"] = paired_bootstrap(cr[c], cr["random"])
            if n == len(y):
                row["accuracy_by_subset"] = {s: {c: float(v[subset == s].mean()) for c, v in cr.items()}
                                             for s in ("ARC-Easy", "ARC-Challenge")}
        else:
            for c in cr:
                if c != "closed":
                    paired[f"{c}_minus_closed"] = paired_bootstrap(cr[c], cr["closed"])
            if "table" in cr:
                for c in ("raw_sent", "raw_chunk"):
                    if c in cr:
                        paired[f"table_minus_{c}"] = paired_bootstrap(cr["table"], cr[c])
                paired["reader_table_minus_solver_table_kb_fused"] = paired_bootstrap(cr["table"], solver["table__kb_fused"][:n])
        row["paired"] = paired
        rep["models"][model] = row
        for c, v in cr.items():
            credits[f"{model}__{c}"] = v.astype(np.float32)
        print(model, json.dumps(row["accuracy"]))
    name = a.out or ("arm2" if a.arm == 2 else "arm3_reader")
    save_json(RESULTS / f"{name}.json", rep)
    np.savez_compressed(RESULTS / f"{name}_credit.npz", **credits)


if __name__ == "__main__":
    main()
