#!/usr/bin/env python3
"""Tasks per hour with many tasks sharing the GPU (PLAN.md P5', 'tasks run concurrently up to 64 lanes').

    python3 throughput.py --ids 20-35 --out results/throughput.json

For G dev tasks per arm, the lanes of all tasks go through the engine together (up to 64 at once, extra prompts queue):
  solo      G prompts of ~17K tokens, one lane each
  fwd       round 1: 4G shard prompts; round 2: each pooled prompt repeated 4 times (independent lanes, so its small
            prefill is paid per copy, as a cross-task batch without shared prefixes would pay it)
  fwd8      round 1: 8G shard prompts; round 2: each pooled prompt repeated 8 times
  vote8     8 samples per task from one shared prefill, tasks one after another (shared prefixes cannot span tasks)
Run on a quiet GPU. Reports wall-clock, prefill and generated tokens, and tasks per hour per arm. Accuracy is not scored
here (these are dev tasks; the main run scores accuracy).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import harness as h  # noqa: E402


def timed(name: str, prompts: list[str], params: dict, lanes: int | None = None, shared_n: int | None = None) -> dict:
    c = h.call(name, prompts, params, lanes=lanes, shared_n=shared_n)
    return {k: v for k, v in c.items() if k != "rows"}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ids", default="20-35")
    ap.add_argument("--out", default=os.path.join(HERE, "results", "throughput.json"))
    ap.add_argument("--max-lanes", type=int, default=64)
    a = ap.parse_args()
    os.environ.setdefault("INKLING_BATCH_PROGRESS_FILE", os.path.join(HERE, "results", "progress.json"))
    h.eng._log = lambda m: None
    tasks = h.load_tasks("dev", h.parse_ids(a.ids))
    G = len(tasks)
    out: dict = {"tasks": G, "ids": a.ids, "max_lanes": a.max_lanes, "arms": {}}

    # solo
    t0 = time.time()
    c = timed("solo-batch", [h.solo_prompt(t) for t in tasks], h.sp(h.ANSWER_TOKENS, 11), lanes=min(G, a.max_lanes))
    out["arms"]["solo"] = {"calls": [c], "wall_s": round(time.time() - t0, 1)}
    print(f"solo   : {G} tasks in {out['arms']['solo']['wall_s']} s", flush=True)

    # fwd and fwd8
    for tag, key, n_ans in (("fwd", "shards", 4), ("fwd8", "shards8", 8)):
        t0 = time.time()
        p1, owner = [], []
        for t in tasks:
            n = len(t[key])
            for i, s in enumerate(t[key]):
                p1.append(h.extract_prompt(t, s, i + 1, n, False))
                owner.append(t["id"])
        c1 = h.call(f"{tag}-r1", p1, h.sp(h.EXTRACT_TOKENS, 12), lanes=min(len(p1), a.max_lanes))
        reports: dict[int, list[str]] = {}
        for tid, r in zip(owner, c1["rows"]):
            reports.setdefault(tid, []).append(r["content"].strip() or "NONE")
        p2 = [h.pooled_prompt(t, reports[t["id"]], False) for t in tasks for _ in range(n_ans)]
        c2 = timed(f"{tag}-r2", p2, h.sp(h.ANSWER_TOKENS, 13), lanes=min(len(p2), a.max_lanes))
        out["arms"][tag] = {"calls": [{k: v for k, v in c1.items() if k != "rows"}, c2], "wall_s": round(time.time() - t0, 1)}
        print(f"{tag:7s}: {G} tasks in {out['arms'][tag]['wall_s']} s", flush=True)

    # vote8, tasks one after another
    t0 = time.time()
    calls = [timed("vote8", [h.solo_prompt(t)], h.sp(h.ANSWER_TOKENS, 14), shared_n=8) for t in tasks]
    out["arms"]["vote8"] = {"calls": calls, "wall_s": round(time.time() - t0, 1)}
    print(f"vote8  : {G} tasks in {out['arms']['vote8']['wall_s']} s", flush=True)

    for k, v in out["arms"].items():
        v["tasks_per_hour"] = round(3600 * G / v["wall_s"], 1)
        v["prompt_tokens_computed"] = sum(c["prompt_tokens_computed"] for c in v["calls"])
        v["gen_tokens"] = sum(c["gen_tokens"] for c in v["calls"])
        v["prefill_s"] = round(sum(c["prefill_ms"] for c in v["calls"]) / 1000, 1)
        v["decode_s"] = round(sum(c["gen_ms"] for c in v["calls"]) / 1000, 1)
        v["contended"] = any(c["contended"] for c in v["calls"])
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    print("\narm      tasks/h  wall_s  prefill tok  prefill s  gen tok  decode s  contended")
    for k, v in out["arms"].items():
        print(f"{k:7s} {v['tasks_per_hour']:8.1f} {v['wall_s']:7.1f} {v['prompt_tokens_computed']:11d} {v['prefill_s']:9.1f} "
              f"{v['gen_tokens']:8d} {v['decode_s']:8.1f}  {v['contended']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
