"""Fixtures for test/check_pre.mjs: raw RGB of each page and the processor's pixel values and prompt ids.

    python3 test/make_pre_fixture.py IMAGE... --out out/prefix
"""
import argparse
import json
from pathlib import Path

import numpy as np
from PIL import Image
from transformers import AutoProcessor
from transformers.models.granite_docling.image_processing_pil_granite_docling import (
    GraniteDoclingImageProcessorPil,
)

HF = Path("/home/user/hf")
ap = argparse.ArgumentParser()
ap.add_argument("images", nargs="+")
ap.add_argument("--out", required=True)
ap.add_argument("--prompt", default="<doclang>")
a = ap.parse_args()
out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
proc = AutoProcessor.from_pretrained(HF)
pil = GraniteDoclingImageProcessorPil(**json.loads((HF / "processor_config.json").read_text())["image_processor"])
index = []
for path in a.images:
    name = Path(path).stem
    im = Image.open(path).convert("RGB")
    rgb = np.asarray(im, dtype=np.uint8)
    (out / f"{name}.rgb").write_bytes(rgb.tobytes())
    msgs = [{"role": "user", "content": [{"type": "image", "image": im}, {"type": "text", "text": a.prompt}]}]
    rec = {"name": name, "width": im.size[0], "height": im.size[1]}
    for fine in (False, True):
        x = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="np",
                                     processor_kwargs={"fine_route": fine})
        rec["ids_fine" if fine else "ids"] = x["input_ids"][0].tolist()
    pv = x["pixel_values"][0][x["pixel_attention_mask"][0]].astype(np.float32)
    (out / f"{name}.tv.f32").write_bytes(pv.tobytes())
    pp = pil(images=[[im]], return_tensors="np")
    pv2 = pp["pixel_values"][0][pp["pixel_attention_mask"][0]].astype(np.float32)
    (out / f"{name}.pil.f32").write_bytes(pv2.tobytes())
    rec["tiles"] = int(pv.shape[0]); rec["tiles_pil"] = int(pv2.shape[0])
    rec["tv_vs_pil_maxdiff"] = float(np.abs(pv - pv2).max()) if pv.shape == pv2.shape else None
    index.append(rec)
    print(name, rec["width"], rec["height"], rec["tiles"], rec["tv_vs_pil_maxdiff"], flush=True)
(out / "index.json").write_text(json.dumps(index))
