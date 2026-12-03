"""Can PP-DocLayoutV4 drive smaller OCR models? Layout boxes, then PP-OCRv6 tiny / small or PaddleOCR-VL per region.

    python3 run/layout_study.py [--pages 12] [--seed 1] [--out results/layout_study.json]

Pages: a deterministic sample of OmniDocBench pages, half English and half simplified Chinese, at most two per data
source. Per page:
  1. PP-DocLayoutV4 (transformers, fp32, CPU) finds regions; time it.
  2. Every ground-truth text element (text_block or title, not ignored) is matched to the layout region of greatest
     IoU among text-like labels (IoU >= 0.5); recall per category, tables and display equations included, says how
     often the layout model finds what the benchmark annotates.
  3. Each matched text region is cropped from the page and read by PP-OCRv6 tiny, PP-OCRv6 small and PaddleOCR-VL
     ("OCR:", bf16 weights in fp32). Score: 1 - normalized edit distance to the element's ground truth (run/score.py
     normalization); an unmatched element scores 0 for every recognizer.
Also, on the ground-truth crops of the sweep selection (out/odb/selection.json, text and titles), PP-OCRv6 tiny and
small read the same crop, which separates recognizer error from layout error; PaddleOCR-VL's reading of those crops
is the bf16 arm of the quantization sweep (results/sweep.json), so it is not repeated here.
Checkpoints per page to the output file, so a rerun resumes.
"""
import argparse
import json
import random
import sys
import time
from pathlib import Path

import numpy as np
import torch
from huggingface_hub import hf_hub_download
from PIL import Image

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import layout  # noqa: E402
import score  # noqa: E402
from ppocr import PPOCR  # noqa: E402

ODB = HERE.parent / "out" / "odb"
VL = HERE.parent / "out" / "hf" / "vl18"
TEXT_LABELS = {"text", "paragraph_title", "doc_title", "abstract", "content", "reference_content", "footnote",
               "aside_text", "figure_title", "vertical_text", "vision_footnote", "header", "footer", "algorithm"}
CAT_LABELS = {"text_block": TEXT_LABELS, "title": TEXT_LABELS, "table": {"table"}, "equation_isolated": {"display_formula"}}


def iou(a, b):
    x0, y0, x1, y1 = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x1 - x0) * max(0.0, y1 - y0)
    u = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / u if u > 0 else 0.0


def box_of(poly):
    return [min(poly[0::2]), min(poly[1::2]), max(poly[0::2]), max(poly[1::2])]


class VLReader:
    def __init__(self, threads=4):
        from transformers import AutoModelForImageTextToText, AutoProcessor
        torch.set_num_threads(threads)
        self.proc = AutoProcessor.from_pretrained(VL, backend="pil")
        self.model = AutoModelForImageTextToText.from_pretrained(VL, dtype=torch.float32).eval()
        self.model.generation_config.use_cache = True

    @torch.inference_mode()
    def read(self, image, task="OCR:", max_new=768):
        msgs = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": task}]}]
        inp = self.proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt",
                                            processor_kwargs={"images_kwargs": {"size": {"shortest_edge": 112896, "longest_edge": 1280 * 28 * 28}}})
        self.model.model.rope_deltas = None
        gen = self.model.generate(**inp, max_new_tokens=max_new, do_sample=False)
        ids = gen[0, inp["input_ids"].shape[1]:].tolist()
        return self.proc.decode(ids[:-1] if ids[-1:] == [self.proc.tokenizer.eos_token_id] else ids)


def pick_pages(n, seed, cap=2):
    pages = json.loads((ODB / "OmniDocBench.json").read_text())
    used = {s["page"] for s in json.loads((ODB / "selection.json").read_text())}
    rng = random.Random(seed)
    rng.shuffle(pages)
    out, per_src = [], {}
    for lang in ("english", "simplified_chinese"):
        k = 0
        for p in pages:
            a = p["page_info"]["page_attribute"]
            src = a["data_source"]
            if k == n // 2 or a["language"] != lang or p["page_info"]["image_path"] in used or per_src.get(src, 0) >= cap:
                continue
            n_text = sum(1 for e in p["layout_dets"] if e["category_type"] in ("text_block", "title") and not e.get("ignore"))
            if not 3 <= n_text <= 30:
                continue
            per_src[src] = per_src.get(src, 0) + 1
            out.append(p)
            k += 1
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", type=int, default=12)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--out", default=str(HERE.parent / "results" / "layout_study.json"))
    ap.add_argument("--no-vl", action="store_true")
    a = ap.parse_args()
    out = Path(a.out)
    res = json.loads(out.read_text()) if out.exists() else {"pages": {}, "gt_crops": {}}
    ocr = {s: PPOCR(s) for s in ("tiny", "small")}
    vl = None if a.no_vl else VLReader()
    readers = dict(ocr)
    if vl:
        readers["vl"] = vl

    def read_all(img, only=None):
        r = {}
        rgb = np.asarray(img)
        for name, rd in readers.items():
            if only and name not in only:
                continue
            t0 = time.time()
            txt = rd.read(img) if name == "vl" else " ".join(l[1] for l in rd.read(rgb))
            r[name] = {"text": txt, "ms": round((time.time() - t0) * 1000)}
        return r

    # recognizers on the ground-truth crops
    for s in json.loads((ODB / "selection.json").read_text()):
        if s["category"] not in ("text_block", "title") or s["id"] in res["gt_crops"]:
            continue
        r = read_all(Image.open(ODB / "crops" / f"{s['id']}.png").convert("RGB"), only=("tiny", "small"))
        for name in r:
            r[name]["score"] = score.score(s, r[name]["text"])["score"]
        r["lang"], r["category"] = s["lang"], s["category"]
        res["gt_crops"][s["id"]] = r
        out.write_text(json.dumps(res, ensure_ascii=False, indent=1))
        print(s["id"], {k: round(v["score"], 3) for k, v in r.items() if isinstance(v, dict)}, flush=True)

    proc, model = layout.load()
    for p in pick_pages(a.pages, a.seed):
        name = p["page_info"]["image_path"]
        if name in res["pages"]:
            continue
        page = Image.open(hf_hub_download("opendatalab/OmniDocBench", f"images/{name}", repo_type="dataset")).convert("RGB")
        det = layout.detect(proc, model, page)
        regions = det["regions"]
        rec = {"lang": p["page_info"]["page_attribute"]["language"], "source": p["page_info"]["page_attribute"]["data_source"],
               "size": list(page.size), "layout_ms": det["ms"], "n_regions": len(regions), "recall": {}, "elements": []}
        for cat, labels in CAT_LABELS.items():
            gts = [e for e in p["layout_dets"] if e["category_type"] == cat and not e.get("ignore")]
            hit = sum(1 for e in gts if any(r["label"] in labels and iou(box_of(e["poly"]), r["box"]) >= 0.5 for r in regions))
            rec["recall"][cat] = [hit, len(gts)]
        for e in p["layout_dets"]:
            if e["category_type"] not in ("text_block", "title") or e.get("ignore") or not e.get("text"):
                continue
            g = box_of(e["poly"])
            best = max(((iou(g, r["box"]), r) for r in regions if r["label"] in TEXT_LABELS), key=lambda t: t[0], default=(0, None))
            el = {"category": e["category_type"], "gt": e["text"], "iou": round(best[0], 3)}
            if best[0] >= 0.5:
                b = best[1]["box"]
                crop = page.crop((max(0, int(b[0])), max(0, int(b[1])), min(page.width, int(np.ceil(b[2]))), min(page.height, int(np.ceil(b[3])))))
                el["label"] = best[1]["label"]
                r = read_all(crop)
                for k in r:
                    r[k]["score"] = score.score({"category": e["category_type"], "gt": e["text"]}, r[k]["text"])["score"]
                el["read"] = r
            rec["elements"].append(el)
        res["pages"][name] = rec
        out.write_text(json.dumps(res, ensure_ascii=False, indent=1))
        sc = {k: np.mean([el["read"][k]["score"] if "read" in el else 0.0 for el in rec["elements"]]) for k in readers}
        print(name, rec["lang"], rec["source"], "recall", rec["recall"], {k: round(v, 3) for k, v in sc.items()}, flush=True)
    print("LAYOUT_STUDY_DONE", flush=True)


if __name__ == "__main__":
    main()
