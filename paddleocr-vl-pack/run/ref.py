"""Reference run of PaddlePaddle/PaddleOCR-VL-1.8 in fp32 on CPU (bf16 weights upcast exactly), transformers 5.25.0.

    python3 run/ref.py IMAGE [--task ocr] [--max-new 512] [--min-pixels N] [--max-pixels N] [--scheme bf16]
                      [--out results/ref-NAME.json] [--fixture out/fixture/NAME]

Writes the prompt ids, the generated ids and text, and timing. --fixture writes the tensors the engine parity page
reads (test/engine.html): pixel patches, grid, prompt ids and 3-D positions, vision embeddings, the output of vision
layer 0, the vision output after post_layernorm, the projector output (image features), the last-position prefill
logits and the greedy ids, as raw little-endian float32 files plus meta.json.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from transformers import AutoModelForImageTextToText, AutoProcessor, LogitsProcessor, LogitsProcessorList

HERE = Path(__file__).resolve().parent
HF = HERE.parent / "out" / "hf" / "vl18"
PROMPTS = {"ocr": "OCR:", "table": "Table Recognition:", "formula": "Formula Recognition:", "chart": "Chart Recognition:",
           "spotting": "Spotting:", "seal": "Seal Recognition:"}

ap = argparse.ArgumentParser()
ap.add_argument("image")
ap.add_argument("--task", default="ocr", choices=list(PROMPTS))
ap.add_argument("--max-new", type=int, default=512)
ap.add_argument("--min-pixels", type=int, default=112896)
ap.add_argument("--max-pixels", type=int, default=None, help="default 1280*28*28, spotting 2048*28*28 (the model card)")
ap.add_argument("--scheme", default="bf16", help="quant.py scheme applied to the weights (fake quantization)")
ap.add_argument("--out")
ap.add_argument("--fixture")
ap.add_argument("--threads", type=int, default=4)
a = ap.parse_args()
torch.set_num_threads(a.threads)

proc = AutoProcessor.from_pretrained(HF, backend="pil")
model = AutoModelForImageTextToText.from_pretrained(HF, dtype=torch.float32).eval()
model.generation_config.use_cache = True
qinfo = None
if a.scheme != "bf16":
    sys.path.insert(0, str(HERE))
    import quant
    qinfo = quant.apply_scheme(model, a.scheme)

image = Image.open(a.image).convert("RGB")
max_pixels = a.max_pixels or (2048 if a.task == "spotting" else 1280) * 28 * 28
msgs = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": PROMPTS[a.task]}]}]
inp = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt",
                               processor_kwargs={"images_kwargs": {"size": {"shortest_edge": a.min_pixels, "longest_edge": max_pixels}}})
ids = inp["input_ids"][0].tolist()
grid = inp["image_grid_thw"][0].tolist()
print(f"image {image.size} -> grid {grid} ({grid[1] * grid[2]} patches), prompt {len(ids)} tokens", flush=True)

if a.fixture:
    fx = Path(a.fixture)
    fx.mkdir(parents=True, exist_ok=True)
    arrays = {}

    def save(name, t):
        x = t.detach().to(torch.float32).contiguous().numpy()
        x.tofile(fx / f"{name}.f32")
        arrays[name] = list(x.shape)

    m = model.model
    vm = m.visual.vision_model
    caps = {}
    hooks = [vm.embeddings.register_forward_hook(lambda mod, i, o: caps.__setitem__("emb", o)),
             vm.encoder.layers[0].register_forward_hook(lambda mod, i, o: caps.__setitem__("l0", o[0] if isinstance(o, tuple) else o)),
             vm.post_layernorm.register_forward_hook(lambda mod, i, o: caps.__setitem__("last", o))]
    with torch.inference_mode():
        pv = inp["pixel_values"]
        save("pixel_values", pv.reshape(pv.shape[0], -1))
        feats = m.get_image_features(pv, inp["image_grid_thw"]).pooler_output[0]
        for h in hooks:
            h.remove()
        save("vision_emb", caps["emb"].reshape(-1, caps["emb"].shape[-1]))
        save("vision_l0", caps["l0"].reshape(-1, caps["l0"].shape[-1]))
        save("vision_last", caps["last"].reshape(-1, caps["last"].shape[-1]))
        save("image_features", feats)
        pos, delta = m.get_rope_index(inp["input_ids"], inp["mm_token_type_ids"], image_grid_thw=inp["image_grid_thw"])
        m.rope_deltas = None
        out = model(**inp, use_cache=False, logits_to_keep=1)
        save("prefill_logits_last", out.logits[0, -1])
    meta = {"grid": grid, "input_ids": ids, "positions": pos[:, 0].tolist(), "rope_delta": int(delta[0, 0]),
            "image_token_id": model.config.image_token_id, "arrays": arrays, "task": a.task, "scheme": a.scheme}

steps = []


class Clock(LogitsProcessor):
    def __call__(self, input_ids, scores):
        steps.append(time.time())
        return scores


model.model.rope_deltas = None
tm = time.time()
with torch.inference_mode():
    gen = model.generate(**inp, max_new_tokens=a.max_new, do_sample=False, logits_processor=LogitsProcessorList([Clock()]))
new = gen[0, len(ids):].tolist()
text = proc.decode(new[:-1] if new[-1:] == [proc.tokenizer.eos_token_id] else new)
total = time.time() - tm
prefill = steps[0] - tm if steps else None
per_tok = (steps[-1] - steps[0]) / max(1, len(steps) - 1) if len(steps) > 1 else None
print(f"generated {len(new)} tokens in {total:.1f}s (prefill {prefill:.1f}s, {(per_tok or 0) * 1000:.0f} ms/token)")
print(text[:2000])
res = {"image": a.image, "task": a.task, "scheme": a.scheme, "quant": qinfo, "grid": grid, "prompt_ids": ids,
       "generated_ids": new, "text": text, "seconds": total, "prefill_s": prefill, "ms_per_token": per_tok and per_tok * 1000,
       "max_new": a.max_new, "hit_cap": len(new) >= a.max_new}
if a.out:
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1))
if a.fixture:
    meta["generated_ids"] = new
    meta["text"] = text
    (Path(a.fixture) / "meta.json").write_text(json.dumps(meta, ensure_ascii=False))
