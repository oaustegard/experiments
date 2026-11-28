#!/usr/bin/env python3
"""Core ML against ONNX Runtime on Indra's 15 reference pages (indra-browser/results/parity_nolm.json).

  python3 parity.py [--units CPU_AND_NE] [--out results/parity.json]

Per page: is the markdown identical, are the line texts identical, the largest box difference. The reference is the
indra-ocr package's own OrtOCR on ONNX Runtime CPU, same pixels, math off, headers and footers kept (what
indra-browser/run/ref_pages.py records). Run with the venv: work/venv/bin/python parity.py
"""
import argparse, difflib, json, sys, time
from pathlib import Path
import cv2
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import indra_coreml as ic


def page_record(pg):
    return {"markdown": pg.markdown, "lines": [[ln.box, ln.text, ln.conf] for ln in pg.lines], "blocks": pg.blocks}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--units", default="CPU_AND_NE")
    ap.add_argument("--out", type=Path, default=HERE / "results" / "parity.json")
    ap.add_argument("--parts", default="det,rec,order", help="which models run on Core ML; the rest stay on ONNX Runtime")
    a = ap.parse_args()
    pages = [p["page"] for p in json.loads((HERE.parent / "indra-browser/results/parity_nolm.json").read_text())["pages"]]
    ref = ic.make_ocr(coreml=False)
    cml = ic.make_ocr(coreml=True, units=a.units, parts=tuple(a.parts.split(",")))
    rows = []
    for pid in pages:
        gray = cv2.imread(str(HERE / "work/gray" / f"{pid}.png"), cv2.IMREAD_GRAYSCALE)
        r = page_record(ref(gray, True))
        b0 = cml.stats.build_s
        t = time.perf_counter()
        c = page_record(cml(gray, True))
        dt = time.perf_counter() - t
        lt_r, lt_c = [l[1] for l in r["lines"]], [l[1] for l in c["lines"]]
        same_lines = lt_r == lt_c
        box = max((float(np.abs(np.array(x[0]) - np.array(y[0])).max()) for x, y in zip(r["lines"], c["lines"])), default=0.0) \
            if len(r["lines"]) == len(c["lines"]) else None
        # characters that differ, over lines present in both (zip) - 0 when everything matches
        chars = sum(sum(1 for p, q in zip(x, y) if p != q) + abs(len(x) - len(y)) for x, y in zip(lt_r, lt_c)) \
            + sum(len(x) for x in (lt_r[len(lt_c):] if len(lt_r) > len(lt_c) else lt_c[len(lt_r):]))
        ratio = difflib.SequenceMatcher(None, "\n".join(sorted(lt_r)), "\n".join(sorted(lt_c)), autojunk=False).ratio()
        row = {"page": pid, "line_set_same": sorted(lt_r) == sorted(lt_c), "line_text_ratio": round(ratio, 4),
               "markdown_ratio": round(difflib.SequenceMatcher(None, r["markdown"], c["markdown"], autojunk=False).quick_ratio(), 4), "lines_ref": len(lt_r), "lines_coreml": len(lt_c), "same_lines": same_lines,
               "same_markdown": r["markdown"] == c["markdown"], "max_box_diff": box, "differing_chars": chars,
               "total_chars": sum(len(x) for x in lt_r), "s": round(dt, 1), "build_s": round(cml.stats.build_s - b0, 1)}
        rows.append(row)
        print(json.dumps(row), flush=True)
    n = len(rows)
    summ = {"pages": n, "same_markdown": sum(x["same_markdown"] for x in rows), "same_lines": sum(x["same_lines"] for x in rows),
            "lines": sum(x["lines_ref"] for x in rows), "line_set_same": sum(x["line_set_same"] for x in rows),
            "mean_line_text_ratio": round(sum(x["line_text_ratio"] for x in rows) / n, 4), "parts": a.parts, "units": a.units,
            "fallbacks": cml.stats.fallbacks, "calls": cml.stats.calls}
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps({"summary": summ, "pages": rows}, indent=1))
    print(json.dumps(summ))


if __name__ == "__main__":
    main()
