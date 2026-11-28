#!/usr/bin/env python3
"""One-screen progress report for a running harness.py job.   python3 status.py [results/heldout.jsonl]"""
from __future__ import annotations

import json
import os
import re
import statistics
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ARMS = ["solo", "vote", "fwd", "fwd-hub", "ctx-fwd", "fwd8"]


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "results", "heldout.jsonl")
    rows = [json.loads(l) for l in open(path, encoding="utf-8") if '"task"' in l]
    started = None
    sp = path.replace(".jsonl", ".started")
    if os.path.isfile(sp):
        m = re.search(r"started (\S+)", open(sp).read())
        if m:
            started = time.mktime(time.strptime(m.group(1), "%Y-%m-%dT%H:%M:%S"))
    by = {}
    for r in rows:
        by.setdefault(r["task"], {})[r["arm"]] = r
    full = sorted(t for t, a in by.items() if all(k in a for k in ARMS))
    total = 150
    el = (time.time() - started) if started else None
    print(f"{time.strftime('%H:%M')}  tasks with all 6 arms: {len(full)}/{total}   rows: {len(rows)}"
          + (f"   elapsed {el / 3600:.2f} h" if el else ""))
    if full and el:
        rate = len(full) / el * 3600
        print(f"rate {rate:.1f} tasks/h   ETA {(total - len(full)) / rate:.1f} h more")
    if full:
        print("accuracy so far on completed tasks (n=%d):" % len(full))
        acc = {k: sum(by[t][k]["result"]["correct"] for t in full) / len(full) for k in ARMS}
        print("  " + "   ".join(f"{k} {100 * v:.0f}%" for k, v in acc.items()))
        v16 = [sum(c == by[t]['vote']['answer'] for c in by[t]['vote']['result']['choices']) / 16 for t in full]
        print(f"  mean per-sample accuracy in the 16 vote lanes {100 * statistics.mean(v16):.0f}%")
        rec = [by[t]["fwd"]["result"].get("extraction_recall_decisive") for t in full]
        rec = [sum(x) / len(x) for x in rec if x]
        if rec:
            print(f"  fwd extraction recall of decisive facts {100 * statistics.mean(rec):.0f}%")
    cont = sum(1 for r in rows if r["tokens"]["contended"])
    waited = sum(c.get("waited_s", 0) for r in rows for c in r["calls"])
    unparsed = sum(r["result"]["unparsed"] for r in rows)
    print(f"contended rows {cont}/{len(rows)}   waited for quiet GPU {waited / 60:.1f} min total   unparsed answers {unparsed}")
    try:
        out = subprocess.run(["pmset", "-g", "batt"], capture_output=True, text=True, timeout=10).stdout
        m = re.search(r"(\d+)%;\s*([^;]+);", out)
        print("battery:", f"{m.group(1)}% {m.group(2)}" if m else "unknown")
    except (OSError, subprocess.SubprocessError):
        pass
    alive = subprocess.run(["pgrep", "-f", "harness.py --split heldout"], capture_output=True, text=True).stdout.split()
    print("harness process:", "running (pid %s)" % alive[0] if alive else "NOT RUNNING")
    last = [l for l in open(os.path.join(HERE, "results", "heldout.log")) if l.strip()][-1:]
    print("last log line:", (last[0].strip()[:150] if last else "-"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
