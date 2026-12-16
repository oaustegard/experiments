"""results/parity.json from a fetched bridge result (run/bridge/job.js) and run/ref.py's reference pages:
per page, whether the markdown and line texts match the Python package, and both timings.
    python3 run/summarize.py BRIDGE_RESULT.json REF_DIR results/parity.json"""
import json
import sys
from pathlib import Path

res, ref, out = json.loads(Path(sys.argv[1]).read_text()), Path(sys.argv[2]), Path(sys.argv[3])
o = res["outputs"]
pages = {}
for name, p in sorted(o["pages"].items()):
    r = json.loads((ref / f"{name}.json").read_text())
    rt, jt = [l["text"] for l in r["lines"]], [l["text"] for l in p["lines"]]
    pages[name] = {
        "size": [r["w"], r["h"]],
        "same_markdown": p["markdown"] == r["markdown"],
        "lines_python": len(rt), "lines_js": len(jt),
        "same_line_texts": rt == jt,
        "markdown_chars": len(r["markdown"]),
        "rotation": [r["rotation"], p["rotation"]], "skew": [r["skew"], p["skew"]],
        "python_ms": round(r["ms"]), "js_gpu_ms": round(p["ms"]),
        "js_stage_ms": {k: round(v) for k, v in p["timings"].items()},
    }
doc = {
    "device_js": {"tab": res["tabName"], "adapter": res["adapter"], "user_agent": res["ua"]},
    "device_python": "indra-ocr 1.3.1, OrtOCR(threads=1), onnxruntime CPU, in a 4-vCPU Linux container",
    "job": res["id"], "model_load_ms": round(o["loadMs"]), "rec_batch_16x400_ms": round(o["recBatchMs"]),
    "pages_same_markdown": sum(p["same_markdown"] for p in pages.values()), "pages": len(pages),
    "per_page": pages,
}
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
print(f"{doc['pages_same_markdown']}/{doc['pages']} pages with the same markdown")
for n, p in pages.items():
    print(f"{n:20s} md={p['same_markdown']!s:5s} lines {p['lines_python']:3d}/{p['lines_js']:3d} py {p['python_ms']:5d} ms  gpu {p['js_gpu_ms']:5d} ms")
