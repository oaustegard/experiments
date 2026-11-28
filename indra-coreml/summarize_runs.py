#!/usr/bin/env python3
"""Collect each run's headline numbers into results/runs.json: median and mean ms per page, per-stage medians (from the
pipeline's own timers), pages and failures. work/venv/bin/python summarize_runs.py"""
import glob, json, statistics
from pathlib import Path

HERE = Path(__file__).resolve().parent
out = {}
for d in sorted((HERE / "work/runs").iterdir()):
    if d.is_symlink() or not (d / "pages").exists():
        continue
    recs = [json.loads(f.read_text()) for f in (d / "pages").glob("*.json")]
    ok = [r for r in recs if "error" not in r]
    med = lambda k: round(statistics.median([r["timings"][k] for r in ok if k in r["timings"]]), 1)  # noqa: E731
    out[d.name] = {"pages": len(recs), "failed": len(recs) - len(ok),
                   "ms_median": round(statistics.median(r["ms"] for r in ok), 1),
                   "ms_mean": round(statistics.mean(r["ms"] for r in ok), 1),
                   "stage_median_ms": {k: med(k) for k in ("orient_ms", "det_ms", "rec_ms", "order_ms")},
                   "build_ms_total": round(sum(r.get("build_ms", 0) for r in ok))}
(HERE / "results/runs.json").write_text(json.dumps(out, indent=1))
print(json.dumps(out, indent=1))
