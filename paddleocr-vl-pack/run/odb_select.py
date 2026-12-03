"""Pick the OmniDocBench element crops the quantization sweep and the layout study score against.

    python3 run/odb_select.py [--seed 0] [--out out/odb/selection.json] [--crops out/odb/crops]

Deterministic sample from OmniDocBench.json (opendatalab/OmniDocBench): text blocks in English and Chinese, titles,
display equations and small tables, none marked ignore. Text and titles with inline math ($...$) are skipped, so the
text ground truth is plain characters. Downloads each page image it needs from the dataset repo, crops the element's
axis-aligned box and writes the selection (id, page, category, task, box, ground truth, language, source).
"""
import argparse
import json
import random
from pathlib import Path

from huggingface_hub import hf_hub_download
from PIL import Image

HERE = Path(__file__).resolve().parent
ODB = HERE.parent / "out" / "odb"
TASK = {"text_block": "ocr", "title": "ocr", "equation_isolated": "formula", "table": "table"}
QUOTA = [("text_block", "english", 20), ("text_block", "simplified_chinese", 20), ("title", None, 10),
         ("equation_isolated", None, 25), ("table", None, 15)]


def gt_of(e):
    c = e["category_type"]
    return e.get("latex") if c == "equation_isolated" else e.get("html") if c == "table" else e.get("text")


def ok(e, page):
    g = gt_of(e)
    if e.get("ignore") or not g:
        return False
    xs, ys = e["poly"][0::2], e["poly"][1::2]
    w, h = max(xs) - min(xs), max(ys) - min(ys)
    if w < 28 or h < 14:
        return False
    c = e["category_type"]
    if c in ("text_block", "title"):
        return "$" not in g and 10 <= len(g) <= 600
    if c == "equation_isolated":
        return 10 <= len(g) <= 400
    if c == "table":
        return 200 <= len(g) <= 2500
    return False


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out", default=str(ODB / "selection.json"))
    ap.add_argument("--crops", default=str(ODB / "crops"))
    a = ap.parse_args()
    pages = json.loads((ODB / "OmniDocBench.json").read_text())
    rng = random.Random(a.seed)
    pool = {}
    for p in pages:
        info = p["page_info"]
        for e in p["layout_dets"]:
            if e["category_type"] in TASK and ok(e, p):
                pool.setdefault(e["category_type"], []).append((info, e))
    sel, used_pages = [], set()
    for cat, lang, n in QUOTA:
        cands = [x for x in pool[cat] if lang is None or x[0]["page_attribute"]["language"] == lang]
        rng.shuffle(cands)
        k = 0
        for info, e in cands:
            if k == n:
                break
            key = (info["image_path"], cat)
            if key in used_pages:  # at most one element per page and category, for variety
                continue
            used_pages.add(key)
            xs, ys = e["poly"][0::2], e["poly"][1::2]
            sel.append({"id": f"{cat}-{len(sel):03d}", "page": info["image_path"], "category": cat, "task": TASK[cat],
                        "box": [round(min(xs)), round(min(ys)), round(max(xs)), round(max(ys))], "gt": gt_of(e),
                        "lang": info["page_attribute"]["language"], "source": info["page_attribute"]["data_source"]})
            k += 1
    crops = Path(a.crops)
    crops.mkdir(parents=True, exist_ok=True)
    for s in sel:
        path = hf_hub_download("opendatalab/OmniDocBench", f"images/{s['page']}", repo_type="dataset")
        im = Image.open(path).convert("RGB")
        s["page_size"] = list(im.size)
        im.crop(s["box"]).save(crops / f"{s['id']}.png")
    Path(a.out).write_text(json.dumps(sel, ensure_ascii=False, indent=1))
    print(f"{len(sel)} crops -> {crops}, selection {a.out}")


if __name__ == "__main__":
    main()
