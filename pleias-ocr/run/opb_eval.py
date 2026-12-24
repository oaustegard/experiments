"""Pleias-OCR on a fixed sample of Omni Parse Bench pages, scored by the benchmark's own scorer and paired
with the published rows of other systems on the same pages.

Runs INSIDE scripts/jail.sh of oaustegard/claude-workspace: it imports pleias_ocr and omni_parse_bench, code
nobody here wrote.

    pages   read every page with upstream's CPU engine (PDF pages rendered by pdfium at 200 DPI, gray, as
            Anything to Text renders them) -> OUT/<page_id>.json; a page already there is skipped
    grade   those predictions and the published verdicts (results.parquet) through the same summary

    python3 run/opb_eval.py pages --repo pleias --ds ds --pages pages.txt --out out/fp32
    python3 run/opb_eval.py grade --ds ds --pages pages.txt --run out/fp32 --systems "Indra OCR" --out opb.json
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import traceback
from pathlib import Path

# upstream element types -> the benchmark's block labels. barcode and separator elements carry nothing it names.
KINDS = {"title": "heading", "heading": "heading", "header": "page_furniture", "footer": "page_furniture",
         "page_number": "page_furniture", "paragraph": "text", "handwritten_note": "text", "label": "text",
         "other": "text", "marginalia": "text", "footnote": "footnote", "caption": "caption",
         "equation": "equation", "table": "table", "image": "figure", "list": "list"}

_OCR = None


def rows_of(ds: Path, pages: Path) -> list[dict]:
    import pyarrow.parquet as pq

    want = set(pages.read_text().split())
    return [r for r in pq.read_table(ds / "manifest.parquet").to_pylist() if r["page_id"] in want]


def gray_page(src: Path, dpi: float = 200.0, max_px: float = 100e6):
    import cv2
    import numpy as np

    if src.read_bytes()[:1024].find(b"%PDF-") < 0:
        return cv2.imread(str(src), cv2.IMREAD_GRAYSCALE)
    import pypdfium2 as pdfium

    doc = pdfium.PdfDocument(str(src))
    page = doc[0]
    w, h = page.get_size()
    arr = page.render(scale=min(dpi / 72.0, (max_px / max(w * h, 1.0)) ** 0.5), grayscale=True).to_numpy()
    return np.ascontiguousarray(arr[..., 0] if arr.ndim == 3 else arr).copy()


def _init(repo: str, onnx: str):
    global _OCR
    import cv2

    cv2.setNumThreads(1)
    sys.path.insert(0, repo)
    from pleias_ocr import PleiasOCR

    # no_arena: onnxruntime's arena keeps the largest page's buffers, and workers grew to 2.8 GB with it
    _OCR = PleiasOCR(onnx, threads=1, device="cpu", no_arena=True)


def _read(job):
    pid, src, dst = job
    rec = {"page_id": pid}
    try:
        gray = gray_page(Path(src))
        t0 = time.perf_counter()
        r = _OCR.predict_image(gray, page_id=pid, include_furniture=True)
        rec |= {"ms": round(1000 * (time.perf_counter() - t0), 1), "size": [int(gray.shape[1]), int(gray.shape[0])],
                "markdown": r["markdown"], "elements": r["json"]["elements"], "page": r["json"]["page"]}
    except Exception as e:  # noqa: BLE001 - a failed page fails its tests
        rec["error"] = f"{type(e).__name__}: {e}\n{traceback.format_exc()[-1500:]}"
    tmp = Path(dst).with_suffix(".tmp")
    tmp.write_text(json.dumps(rec, ensure_ascii=False))
    tmp.rename(dst)
    return "error" not in rec


def pages(a):
    # ProcessPoolExecutor and not Pool: a worker killed for memory raises here, where Pool would wait forever
    from concurrent.futures import ProcessPoolExecutor, as_completed
    from multiprocessing import get_context

    a.out.mkdir(parents=True, exist_ok=True)
    jobs = [(r["page_id"], str(a.ds / r["doc_path"]), str(a.out / f"{r['page_id']}.json")) for r in rows_of(a.ds, a.pages)]
    todo = [j for j in jobs if not Path(j[2]).exists()]
    print(f"{len(jobs)} pages, {len(todo)} to read", flush=True)
    t0 = time.time()
    with ProcessPoolExecutor(a.workers, get_context("spawn"), _init, (str(a.repo), str(a.onnx or a.repo / "onnx")),
                             max_tasks_per_child=25) as pool:
        for i, f in enumerate(as_completed([pool.submit(_read, j) for j in todo]), 1):
            f.result()
            if i % 40 == 0 or i == len(todo):
                print(f"{i}/{len(todo)} {time.time() - t0:.0f}s", flush=True)


def prediction(rec: dict, wants) -> dict:
    from omni_parse_bench.harness import markdown

    out = {}
    if "html" in wants:
        out["html"] = markdown.to_html(rec["markdown"])
    if "blocks" in wants:
        out["blocks"] = []
        for e in rec["elements"]:
            lab, b = KINDS.get(e["type"]), e.get("bbox")
            if not lab or not b:
                continue
            b = [min(max(v / 1000.0, 0.0), 1.0) for v in b]
            if b[2] > b[0] and b[3] > b[1]:
                out["blocks"].append({"label": lab, "bbox": b, "text": " ".join(str(e.get("text") or "").split())})
    return out


def _grade(job):
    r, ds, run, systems, verdicts = job
    from omni_parse_bench import data
    from omni_parse_bench.scorers import unit_tests
    from omni_parse_bench.scorers.unit_tests import compare

    ds = Path(ds)
    page = data.Page(r["page_id"], r["document"], r["suite"], ds / r["doc_path"], ds / r["gt_path"], tuple(r["outputs"]))
    tests = unit_tests.tests.read(page.gt_path)
    U = unit_tests.UnitTests()
    on = {"row": {"document": page.document, "suite": page.suite}, "page_id": page.page_id}
    out = {}
    for x in run:
        f = Path(x) / f"{r['page_id']}.json"
        rec = json.loads(f.read_text()) if f.exists() else {"error": "missing"}
        try:
            s = U.score_failure(tests) if "error" in rec else U.score(prediction(rec, page.outputs), tests)
        except Exception as e:  # noqa: BLE001 - output the scorer cannot read fails its page
            rec["error"] = f"{type(e).__name__}: {e}"
            s = U.score_failure(tests)
        if "error" in rec:
            print(f"failed: {Path(x).name} {r['page_id']}: {rec['error'][:200]}", file=sys.stderr, flush=True)
        out[Path(x).name] = s.result | on
    real = compare.score
    for sysname in systems:
        vs = [unit_tests.Verdict(*v) for v in verdicts.get(sysname, [])]
        try:
            compare.score = lambda pred, ts, vs=vs: vs
            out[sysname] = (U.score({}, tests) if vs else U.score_failure(tests)).result | on
        finally:
            compare.score = real
    return out


def grade(a):
    from multiprocessing import get_context

    import pyarrow.parquet as pq
    from omni_parse_bench import uncertainty
    from omni_parse_bench.scorers import unit_tests

    systems = [s for s in a.systems.split(",") if s]
    rows = rows_of(a.ds, a.pages)
    ids = {r["page_id"] for r in rows}
    by: dict[str, dict[str, list]] = {}
    for x in pq.read_table(a.ds / "results.parquet", columns=["system", "page_id", "test_id", "result", "why"],
                           filters=[("system", "in", systems), ("page_id", "in", list(ids))]).to_pylist():
        by.setdefault(x["page_id"], {}).setdefault(x["system"], []).append((x["test_id"], x["result"], x["why"] or ""))
    jobs = [(r, str(a.ds), [str(x) for x in a.run], systems, by.get(r["page_id"], {})) for r in rows]
    with get_context("spawn").Pool(a.workers) as pool:
        got = list(pool.imap(_grade, jobs, chunksize=4))
    lines = {k: [g[k] for g in got] for k in got[0]}
    U = unit_tests.UnitTests()
    out = {"pages": len(rows), "summaries": {}, "paired": {}}
    for k, ls in lines.items():
        s = U.summarize(ls)
        out["summaries"][k] = {"score": s["score"],
                               "families": {f: {"score": v["score"], "tests": v["tests"]} for f, v in s["families"].items()},
                               "per_suite": {f: [round(v["score"], 4), v["tests"]] for f, v in s["per_suite"].items()}}
    names = list(lines)
    for i, x in enumerate(names):
        for y in names[i + 1:]:
            p = uncertainty.paired(lines[x], lines[y], resamples=1000, seed=0)
            out["paired"][f"{x} vs {y}"] = {k: p["headline"][k] for k in ("a", "b", "gap", "low", "high")}
    for x in a.run:
        ms = sorted(json.loads(f.read_text()).get("ms", 0) for f in Path(x).glob("*.json"))
        out["summaries"][Path(x).name] |= {"ms_median": ms[len(ms) // 2], "ms_p90": ms[int(len(ms) * .9)]}
    a.out.write_text(json.dumps(out, indent=1))
    for k, s in out["summaries"].items():
        print(f"{k:24s} {100 * s['score']:6.2f}  " + "  ".join(f"{f} {100 * v['score']:.1f}" for f, v in s["families"].items()))
    for k, v in out["paired"].items():
        print(f"{k}: gap {100 * v['gap']:+.2f} [{100 * v['low']:+.2f}, {100 * v['high']:+.2f}]")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pages")
    p.add_argument("--repo", type=Path, required=True)
    p.add_argument("--onnx", type=Path)
    g = sub.add_parser("grade")
    g.add_argument("--run", type=Path, action="append", required=True)
    g.add_argument("--systems", default="Indra OCR")
    for q in (p, g):
        q.add_argument("--ds", type=Path, required=True)
        q.add_argument("--pages", type=Path, required=True)
        q.add_argument("--out", type=Path, required=True)
        q.add_argument("--workers", type=int, default=4)
    a = ap.parse_args()
    {"pages": pages, "grade": grade}[a.cmd](a)
