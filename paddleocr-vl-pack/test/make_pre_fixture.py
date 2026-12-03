"""Fixture for test/check_pre.mjs: raw RGB bytes, the processor's (PIL backend) pixel values, grid and prompt ids.

    python3 test/make_pre_fixture.py out/pre    # images below; writes NAME.rgb, NAME.f32 and index.json
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from transformers import AutoProcessor

ROOT = Path(__file__).resolve().parents[1]
PROMPTS = {"ocr": "OCR:", "table": "Table Recognition:", "formula": "Formula Recognition:", "spotting": "Spotting:"}
CASES = [("date", "out/img/crop_date.png", "ocr", 3136), ("demo", "out/img/demo.png", "ocr", 112896),
         ("general", "out/img/images/paddle_general_ocr_001.png", "ocr", 112896),
         ("demo_spotting", "out/img/demo.png", "spotting", 112896),
         ("text", "out/odb/crops/text_block-000.png", "ocr", 112896),
         ("table", "out/odb/crops/table-075.png", "table", 112896),
         ("formula", "out/odb/crops/equation_isolated-050.png", "formula", 112896)]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
proc = AutoProcessor.from_pretrained(ROOT / "out/hf/vl18", backend="pil")
index = []
for name, path, task, mn in CASES:
    im = Image.open(ROOT / path).convert("RGB")
    mx = (2048 if task == "spotting" else 1280) * 28 * 28
    msgs = [{"role": "user", "content": [{"type": "image", "image": im}, {"type": "text", "text": PROMPTS[task]}]}]
    inp = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt",
                                   processor_kwargs={"images_kwargs": {"size": {"shortest_edge": mn, "longest_edge": mx}}})
    np.asarray(im, np.uint8).tofile(out / f"{name}.rgb")
    inp["pixel_values"].float().numpy().astype("<f4").tofile(out / f"{name}.f32")
    index.append({"name": name, "width": im.width, "height": im.height, "task": task, "min_pixels": mn, "max_pixels": mx,
                  "grid": inp["image_grid_thw"][0].tolist(), "ids": inp["input_ids"][0].tolist()})
    print(name, im.size, index[-1]["grid"])
(out / "index.json").write_text(json.dumps(index))
