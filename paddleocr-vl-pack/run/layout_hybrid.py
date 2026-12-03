"""Routing rule for the layout study: a text region goes to PaddleOCR-VL only when the layout model also found an
inline formula inside it, otherwise to PP-OCRv6 small. Re-runs PP-DocLayoutV4 on the study's pages (deterministic),
repeats run/layout_study.py's matching, and scores the rule from the reads already in results/layout_study.json.

    python3 run/layout_hybrid.py [--study results/layout_study.json] [--out results/layout_hybrid.json]
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
from huggingface_hub import hf_hub_download
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import layout  # noqa: E402
from layout_study import ODB, TEXT_LABELS, box_of, iou  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--study", default=str(HERE.parent / "results" / "layout_study.json"))
ap.add_argument("--out", default=str(HERE.parent / "results" / "layout_hybrid.json"))
a = ap.parse_args()
study = json.loads(Path(a.study).read_text())
gt = {p["page_info"]["image_path"]: p for p in json.loads((ODB / "OmniDocBench.json").read_text())}
proc, model = layout.load()
rows = []
for name, rec in study["pages"].items():
    page = Image.open(hf_hub_download("opendatalab/OmniDocBench", f"images/{name}", repo_type="dataset")).convert("RGB")
    regions = layout.detect(proc, model, page)["regions"]
    inl = [r["box"] for r in regions if r["label"] == "inline_formula"]
    els = [e for e in gt[name]["layout_dets"] if e["category_type"] in ("text_block", "title") and not e.get("ignore") and e.get("text")]
    assert len(els) == len(rec["elements"]), name
    for e, el in zip(els, rec["elements"]):
        g = box_of(e["poly"])
        best = max(((iou(g, r["box"]), r) for r in regions if r["label"] in TEXT_LABELS), key=lambda t: t[0], default=(0, None))
        assert abs(round(best[0], 3) - el["iou"]) < 1e-6, (name, best[0], el["iou"])
        if "read" not in el:
            rows.append({"page": name, "lang": rec["lang"], "matched": False})
            continue
        b = best[1]["box"]
        has = any(b[0] <= (f[0] + f[2]) / 2 <= b[2] and b[1] <= (f[1] + f[3]) / 2 <= b[3] for f in inl)
        s = {k: el["read"][k]["score"] for k in ("tiny", "small", "vl")}
        ms = {k: el["read"][k]["ms"] for k in ("tiny", "small", "vl")}
        rows.append({"page": name, "lang": rec["lang"], "matched": True, "inline_formula": has, "gt_has_math": "$" in el["gt"],
                     "score": {**s, "hybrid": s["vl"] if has else s["small"]}, "ms": {**ms, "hybrid": ms["vl"] if has else ms["small"]}})
m = [r for r in rows if r["matched"]]
res = {"elements": len(rows), "matched": len(m), "routed_to_vl": sum(r["inline_formula"] for r in m),
       "routing_vs_gt_math": {"tp": sum(r["inline_formula"] and r["gt_has_math"] for r in m), "fp": sum(r["inline_formula"] and not r["gt_has_math"] for r in m),
                              "fn": sum(not r["inline_formula"] and r["gt_has_math"] for r in m)},
       "score_matched": {k: round(float(np.mean([r["score"][k] for r in m])), 4) for k in ("tiny", "small", "vl", "hybrid")},
       "score_all": {k: round(float(np.mean([r["score"][k] if r["matched"] else 0.0 for r in rows])), 4) for k in ("tiny", "small", "vl", "hybrid")},
       "ms_per_region_cpu": {k: round(float(np.mean([r["ms"][k] for r in m]))) for k in ("tiny", "small", "vl", "hybrid")},
       "rows": rows}
Path(a.out).write_text(json.dumps(res, indent=1))
print({k: v for k, v in res.items() if k != "rows"})
