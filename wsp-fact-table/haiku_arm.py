"""Arm 2, Haiku: 500 ARC test questions closed-book and with the table's facts in the prompt.

    python3 haiku_arm.py build      # haiku/tasks.jsonl from results/arm2_contexts.npz
    S=/mnt/skills/user/dispatching-subagents/scripts/headless_fanout.py
    python3 $S run haiku/tasks.jsonl --work haiku/run --model haiku --tools "" --concurrency 8 --max-usd 5
    python3 haiku_arm.py score      # results/haiku.json

A fixed random sample of 500 test questions (seed 0), 25 per call, two conditions: `closed` and
`facts_opt` (each option's top 2 lines of the headline table under kb_fused, as in the small-model
arm). Each call returns {"answers": [...]} with one letter per question, as structured output.
"""
from __future__ import annotations

import argparse
import json

import numpy as np

from common import HEADLINE_RUN, RESULTS, ROOT, fact_lines, gate_logits, credit, load_arc, paired_bootstrap, save_json

H = ROOT / "haiku"
N, PER_CALL, SEED = 500, 25, 0
SYSTEM = ("Answer each multiple-choice science question with the letter of the correct option. "
          "Return one letter (A, B, C or D) per question, in order, in the `answers` array.")
SYSTEM_FACTS = (SYSTEM + " Each question is preceded by retrieved statements that may or may not be relevant; "
                "use them if they help.")
SCHEMA = {"type": "object", "properties": {"answers": {"type": "array", "items": {"type": "string", "enum": list("ABCD")},
                                                        "minItems": PER_CALL, "maxItems": PER_CALL}},
          "required": ["answers"], "additionalProperties": False}


def sample_ids(n_total: int) -> np.ndarray:
    return np.sort(np.random.default_rng(SEED).choice(n_total, N, replace=False))


def build() -> None:
    qs, opts, _, _ = load_arc("test")
    ids = sample_ids(len(qs))
    ctx = np.load(RESULTS / "arm2_contexts.npz")["facts_opt"]
    lines = [ln for ln in fact_lines(HEADLINE_RUN) if ln.strip()]
    H.mkdir(exist_ok=True)
    with open(H / "tasks.jsonl", "w") as f:
        for cond in ("closed", "facts_opt"):
            for b in range(0, N, PER_CALL):
                blocks = []
                for k, i in enumerate(ids[b:b + PER_CALL], 1):
                    body = f"Question {k}: {qs[i].strip()}\n" + "\n".join(f"{l}. {o}" for l, o in zip("ABCD", opts[i]))
                    if cond == "facts_opt":
                        body = "Statements:\n" + "\n".join(f"- {lines[j]}" for j in ctx[i] if j >= 0) + "\n" + body
                    blocks.append(body)
                f.write(json.dumps({"id": f"{cond}_{b // PER_CALL:02d}", "tools": "", "json_schema": SCHEMA,
                                    "system_prompt": SYSTEM_FACTS if cond == "facts_opt" else SYSTEM,
                                    "prompt": "\n\n".join(blocks)}) + "\n")
    (H / "sample_ids.json").write_text(json.dumps(ids.tolist()))
    print(f"{2 * N // PER_CALL} tasks, {N} questions per condition")


def score() -> None:
    qs, opts, y, _ = load_arc("test")
    ids = sample_ids(len(qs))
    out, cost, models = {}, 0.0, set()
    for cond in ("closed", "facts_opt"):
        right = np.zeros(N)
        for b in range(0, N, PER_CALL):
            d = json.loads((H / "run" / "results" / f"{cond}_{b // PER_CALL:02d}.json").read_text())
            ans = d["structured_output"]["answers"]
            cost += d["total_cost_usd"]
            models |= set(d.get("modelUsage", {}))
            right[b:b + PER_CALL] = ["ABCD".index(a) == y[i] for a, i in zip(ans, ids[b:b + PER_CALL])]
        out[cond] = right
    table = credit(gate_logits(HEADLINE_RUN, "test"), y)[ids]
    rep = {"n": N, "per_call": PER_CALL, "accuracy": {c: float(v.mean()) for c, v in out.items()},
           "table_model_on_sample": float(table.mean()),
           "facts_opt_minus_closed": paired_bootstrap(out["facts_opt"], out["closed"]),
           "closed_minus_table": paired_bootstrap(out["closed"], table),
           "cost_usd": round(cost, 3), "models": sorted(models)}
    save_json(RESULTS / "haiku.json", rep)
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["build", "score"])
    {"build": build, "score": score}[ap.parse_args().cmd]()
