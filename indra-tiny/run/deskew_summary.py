"""web/bench_deskew.js output -> results/deskew_*.json: the per-page rows without the markdown, whether each page's
markdown is the Python package's (REF_DIR/<page>.json, from run/ref.py), and the range of each stage over the pages.

    python3 run/deskew_summary.py BENCH.json REF_DIR "MACHINE" > results/deskew_t4.json
"""
import json
import sys
from pathlib import Path

bench, ref, machine = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), sys.argv[3]
pages = bench["pages"]
for name, p in pages.items():
    p["markdown_is_python"] = p.pop("markdown") == json.loads((ref / f"{name}.json").read_text())["markdown"]
out = {"machine": machine, "adapter": bench["adapter"], "chrome": bench.get("chrome"), "pages_total": len(pages),
       "same_angle": sum(p["same_angle"] for p in pages.values()),
       "same_markdown_js_gpu": sum(p["same_markdown"] for p in pages.values()),
       "markdown_is_python": sum(p["markdown_is_python"] for p in pages.values()),
       "rotated_pixels_off_max": max(p["rotated_pixels_off"] for p in pages.values())}
for stage in ("skew", "orient", "page"):
    for arm in ("js", "gpu"):
        v = [p[f"{arm}_ms"][stage] for p in pages.values()]
        out[f"{stage}_{arm}_ms_min"], out[f"{stage}_{arm}_ms_max"] = round(min(v)), round(max(v))
print(json.dumps({**out, "pages": pages}, indent=1))
