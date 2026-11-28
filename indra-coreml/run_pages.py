#!/usr/bin/env python3
"""Run Indra OCR over a list of Omni Parse Bench pages and write what ocria-pack/run/grade.py reads.

  python3 run_pages.py --engine ort|coreml --pages work/sample250.txt --out work/runs/indra-coreml
      [--units CPU_AND_NE] [--workers 4]   (workers: ort only; Core ML runs in one process)

One pages/<page_id>.json per page: markdown, the page's size, blocks (Indra's labels mapped to the benchmark's, as
the benchmark's indra-ocr adapter does), and ms. For Core ML, ms leaves out the time spent converting, loading and
first-compiling a shape (build_ms, kept beside it). A page already written is skipped, so a run can be resumed.
"""
import argparse, json, sys, time, traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

LABELS = {"Text": "text", "Table-Of-Contents": "text", "Section-Header": "heading", "Page-Header": "page_furniture",
          "Page-Footer": "page_furniture", "List-Group": "list", "Caption": "caption", "Footnote": "footnote",
          "Table": "table", "Form": "form"}  # the benchmark's indra-ocr adapter's LABELS
_OCR = None
_GRAY = HERE / "work" / "gray"


def _init(engine, units, rec_units=None):
    global _OCR
    import indra_coreml as ic

    _OCR = ic.make_ocr(coreml=(engine == "coreml"), units=units, rec_units=rec_units, order_units=rec_units)


def _page(job):
    import cv2

    pid, out = job
    rec = {"page_id": pid}
    b0 = _OCR.stats.build_s
    t0 = time.perf_counter()
    rec["t0"] = round(time.time(), 3)  # epoch seconds, to join against a GPU-utilization log
    try:
        gray = cv2.imread(str(_GRAY / f"{pid}.png"), cv2.IMREAD_GRAYSCALE)
        pg = _OCR(gray, True)
        h, w = gray.shape
        if int(pg.rotation or 0) % 180:
            h, w = w, h
        blocks = []
        for b in pg.blocks:
            kind = LABELS.get(b.get("label"))
            x0, y0, x1, y1 = b["bbox"]
            if kind and x1 > x0 and y1 > y0:
                blocks.append({"kind": kind, "bbox": {"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0},
                               "text": b.get("text") or ""})
        rec.update({"markdown": pg.markdown, "width": int(w), "height": int(h), "blocks": blocks,
                    "lines": len(pg.lines), "timings": pg.timings})
    except Exception as e:  # noqa: BLE001
        rec["error"] = f"{type(e).__name__}: {e}\n{traceback.format_exc()[-1200:]}"
    rec["t1"] = round(time.time(), 3)
    total = (time.perf_counter() - t0) * 1000
    build = (_OCR.stats.build_s - b0) * 1000
    rec["ms"] = round(total - build, 1)
    rec["build_ms"] = round(build, 1)
    tmp = out.with_suffix(".tmp")
    tmp.write_text(json.dumps(rec, ensure_ascii=False))
    tmp.rename(out)
    return "error" not in rec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--engine", choices=("ort", "coreml"), required=True)
    ap.add_argument("--pages", type=Path, required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--units", default="CPU_AND_NE", help="compute units for the detector (and the others unless --rec-units)")
    ap.add_argument("--rec-units", default=None, help="compute units for the recogniser and reading-order model, if different")
    ap.add_argument("--workers", type=int, default=1)
    a = ap.parse_args()
    ids = a.pages.read_text().split()
    (a.out / "pages").mkdir(parents=True, exist_ok=True)
    jobs = [(p, a.out / "pages" / f"{p}.json") for p in ids]
    todo = [j for j in jobs if not j[1].exists()]
    print(f"{len(jobs)} pages, {len(todo)} to run ({a.engine})", flush=True)
    t0 = time.time()
    fails = 0
    if a.workers > 1 and a.engine == "ort":
        from multiprocessing import get_context

        with get_context("spawn").Pool(a.workers, _init, (a.engine, a.units, a.rec_units)) as pool:
            for i, ok in enumerate(pool.imap_unordered(_page, todo, chunksize=1), 1):
                fails += not ok
                if i % 10 == 0 or i == len(todo):
                    print(f"{i}/{len(todo)} {time.time() - t0:.0f}s failed={fails}", flush=True)
    else:
        _init(a.engine, a.units, a.rec_units)
        for i, j in enumerate(todo, 1):
            fails += not _page(j)
            if i % 10 == 0 or i == len(todo):
                st = _OCR.stats
                print(f"{i}/{len(todo)} {time.time() - t0:.0f}s failed={fails} builds={st.builds} build_s={st.build_s:.0f} "
                      f"fallbacks={st.fallbacks}", flush=True)
    recs = [json.loads(j[1].read_text()) for j in jobs]
    ms = sorted(r["ms"] for r in recs if "error" not in r)
    summ = {"engine": a.engine, "units": a.units, "rec_units": a.rec_units, "pages": len(recs), "failed": sum("error" in r for r in recs),
            "ms_median": ms[len(ms) // 2] if ms else None, "ms_mean": round(sum(ms) / len(ms), 1) if ms else None,
            "wall_s": round(time.time() - t0)}
    (a.out / "summary.json").write_text(json.dumps(summ, indent=1))
    print(json.dumps(summ), flush=True)


if __name__ == "__main__":
    main()
