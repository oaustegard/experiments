#!/usr/bin/env python3
"""Hindsight labels for every human turn: python3 label.py <model> [batch=8] [workers=4].
Appends to data/labels_<model>.jsonl after each batch, and skips turns already labelled."""
import json, sys, random
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from digest import hindsight
from llm import call, parse_array

HERE = Path(__file__).parent
model = sys.argv[1]
B = int(sys.argv[2]) if len(sys.argv) > 2 else 8
W = int(sys.argv[3]) if len(sys.argv) > 3 else 4
out = HERE / "data" / f"labels_{model}.jsonl"
FIELDS = {"kind": {"chat", "mechanical", "build", "discover", "research"}, "tier": {"haiku", "sonnet", "opus", "fable"},
          "effort": {"low", "medium", "high", "xhigh"}}
BOOLS = ("trouble", "corrected", "foreseeable")

turns = [t for t in map(json.loads, open(HERE / "data" / "turns.jsonl")) if t["kind"] == "human"]
done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()
todo = [t for t in turns if t["id"] not in done]
random.Random(0).shuffle(todo)  # mixed batches: a judge that sees a whole session in one call anchors on it
batches = [todo[i:i + B] for i in range(0, len(todo), B)]
system = (HERE / "rubric.md").read_text()
spent = 0.0


def run(batch):
    text, cost, sec = call("\n\n".join(hindsight(t) for t in batch), model, system)
    rows = []
    ids = {t["id"] for t in batch}
    for a in parse_array(text) or []:
        if (isinstance(a, dict) and a.get("id") in ids and all(a.get(k) in v for k, v in FIELDS.items())
                and all(isinstance(a.get(k), bool) for k in BOOLS)):
            rows.append({k: a[k] for k in ("id", *FIELDS, *BOOLS)})
    return rows, cost or 0.0, sec


with ThreadPoolExecutor(W) as ex, open(out, "a") as f:
    for i, (rows, cost, sec) in enumerate(ex.map(run, batches)):
        spent += cost
        for r in rows:
            f.write(json.dumps(r) + "\n")
        f.flush()
        print(f"{model} batch {i + 1}/{len(batches)} rows {len(rows)} ${spent:.2f} {sec:.0f}s", flush=True)
print("done", model, f"${spent:.2f}")
