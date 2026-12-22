"""Collect the study's headline figures in results/summary.json, which RESULTS.md cites."""
import json
from pathlib import Path

here = Path(__file__).resolve().parent / "results"
rows = [json.loads(line) for line in (here / "study.jsonl").read_text().splitlines()]
levels = {k: {str(r["m"]): r for r in rows if r["k"] == k} for k in ("end", "third")}
assert all(sorted(map(float, v)) == [0, 0.5, 1, 2, 3, 4] for v in levels.values()), {k: sorted(v) for k, v in levels.items()}
keep = {"n": "n", "foul": "foul", "pot": "potLegal", "wrong": "fail", "short": "short", "loose": "loose", "over25": "on25"}
out = {k: {f"x{m}".replace(".", "_"): {a: round(r[b], 4) for a, b in keep.items()} for m, r in sorted(v.items(), key=lambda kv: float(kv[0]))} for k, v in levels.items()}
# the cueing error, as a multiple of a professional's, at which the end-red break gives away what 734 real frames did
REAL = 0.20
pts = sorted((float(m), r["potLegal"]) for m, r in levels["end"].items())
out["end_matches_real_at"] = next((round(a + (REAL - p) / (q - p) * (b - a), 1) for (a, p), (b, q) in zip(pts, pts[1:]) if p <= REAL <= q), None)
sens = here / "sensitivity.json"
if sens.exists():
    s = json.loads(sens.read_text())
    ratio = {n: v["third"]["pot"] / v["end"]["pot"] for n, v in s.items()}
    out["sensitivity"] = {"cases": len(s), "smallest_ratio": round(min(ratio.values()), 1), "smallest_ratio_case": min(ratio, key=ratio.get),
                          **{f"{k}_{name}": fn(v[k]["pot"] for v in s.values()) for k in ("end", "third") for name, fn in (("min", min), ("max", max))}}
(here / "summary.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
