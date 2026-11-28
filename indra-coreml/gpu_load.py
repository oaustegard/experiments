#!/usr/bin/env python3
"""OCR time against the GPU load that happened to be on the machine, from passes over the same pages.

  python3 gpu_load.py --gpu-log /tmp/gpu_util.log --runs work/runs/indra-coreml work/runs/indra-coreml-p2 ... --out results/gpu_load.json

The GPU log is epoch-seconds and the GPU's device utilization (%), one line a second (ioreg AGXAccelerator, "Device
Utilization %"), kept by a logger running for the whole session. Each page record has t0 and t1 (epoch) and ms. A page's
GPU load is the mean utilization over its span (the nearest sample when the span is under a second). Because the passes
run the same pages, each page's time is divided by that page's own median over the passes, so page difficulty drops
out; the ratios are then grouped by GPU load. Not a controlled experiment: the load is whatever else was running.
"""
import argparse, bisect, json, statistics
from pathlib import Path


def load_log(p):
    ts, us = [], []
    for line in open(p):
        parts = line.split()
        if len(parts) == 2 and parts[1].isdigit():
            ts.append(int(parts[0])); us.append(int(parts[1]))
    return ts, us


def mean_util(ts, us, t0, t1):
    i, j = bisect.bisect_left(ts, int(t0)), bisect.bisect_right(ts, int(t1))
    seg = us[i:j]
    if seg:
        return statistics.mean(seg)
    k = min(max(bisect.bisect_left(ts, int(t0)), 0), len(ts) - 1)
    return us[k] if ts else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gpu-log", type=Path, required=True)
    ap.add_argument("--runs", type=Path, nargs="+", required=True)
    ap.add_argument("--out", type=Path, required=True)
    a = ap.parse_args()
    ts, us = load_log(a.gpu_log)
    per_page = {}
    for r, run in enumerate(a.runs):
        for f in (run / "pages").glob("*.json"):
            rec = json.loads(f.read_text())
            if "error" in rec or "t0" not in rec:
                continue
            per_page.setdefault(rec["page_id"], []).append((rec["ms"], mean_util(ts, us, rec["t0"], rec["t1"]), r))
    rows = []
    for pid, obs in per_page.items():
        if len(obs) < 2:
            continue
        base = statistics.median(o[0] for o in obs)
        for ms, u, r in obs:
            if u is not None and base > 0:
                rows.append({"page": pid, "pass": r, "ms": ms, "gpu_util": round(u, 1), "ratio": ms / base})
    bins = [("idle (under 5%)", 0, 5), ("light (5 to 50%)", 5, 50), ("heavy (over 50%)", 50, 101)]
    out = {"pages": len(per_page), "observations": len(rows), "passes": len(a.runs), "bins": []}
    for name, lo, hi in bins:
        sel = [x["ratio"] for x in rows if lo <= x["gpu_util"] < hi]
        out["bins"].append({"bin": name, "n": len(sel), "median_ratio": round(statistics.median(sel), 3) if sel else None,
                            "mean_ratio": round(statistics.mean(sel), 3) if sel else None,
                            "median_ms": round(statistics.median([x["ms"] for x in rows if lo <= x["gpu_util"] < hi]), 1) if sel else None})
    a.out.write_text(json.dumps({**out, "rows": rows}, indent=1))
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
