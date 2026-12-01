"""Reference run of ibm-granite/granite-docling-v2-500m in fp32 on CPU (weights are bf16, upcast exactly).

    python3 run/ref.py IMAGE [--prompt "<doclang>"] [--max-new 512] [--fine auto|0|1] [--out results/ref-NAME.json]
                      [--dump out/dump-NAME.npz]

Writes the router probability, the prompt token ids, the generated ids and text, and per-token timing.
--dump saves intermediate tensors (pixel values, vision taps, image features, deepstack features,
prefill logits of the last position) for engine parity checks.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from transformers import AutoModelForImageTextToText, AutoProcessor

HF = Path("/home/user/hf")
ap = argparse.ArgumentParser()
ap.add_argument("image")
ap.add_argument("--prompt", default="<doclang>")
ap.add_argument("--max-new", type=int, default=512)
ap.add_argument("--fine", default="auto")
ap.add_argument("--out")
ap.add_argument("--dump")
ap.add_argument("--threads", type=int, default=4)
ap.add_argument("--scheme", default="bf16", help="quant.py scheme applied to the weights (fake quantization)")
a = ap.parse_args()
torch.set_num_threads(a.threads)

proc = AutoProcessor.from_pretrained(HF)
model = AutoModelForImageTextToText.from_pretrained(HF, dtype=torch.float32).eval()
if a.scheme != "bf16":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import quant
    quant.apply_scheme(model, a.scheme)
image = Image.open(a.image).convert("RGB")
msgs = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": a.prompt}]}]

def prepare(fine):
    return proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True,
                                    return_tensors="pt", processor_kwargs={"fine_route": fine})

t0 = time.time()
inp = prepare(False)
with torch.inference_mode():
    m = model.model
    last, taps = m.vision_model.encode(inp["pixel_values"][inp["pixel_attention_mask"]])
    logit = m.density_router(last, torch.zeros(last.shape[0], dtype=torch.long), 1)
prob = float(torch.sigmoid(logit)[0])
t_router = time.time() - t0
fine = prob >= model.config.density_router_threshold if a.fine == "auto" else a.fine == "1"
if fine:
    inp = prepare(True)
ids = inp["input_ids"][0].tolist()
print(f"tiles {int(inp['pixel_attention_mask'].sum())} router p={prob:.4f} fine={fine} prompt tokens {len(ids)} ({t_router:.1f}s)", flush=True)

dump = {}
if a.dump:
    with torch.inference_mode():
        pv = inp["pixel_values"][inp["pixel_attention_mask"]]
        dump["pixel_values"] = pv.numpy()
        last, taps = m.vision_model.encode(pv)
        dump["vision_last"] = last.numpy()
        for i, t in enumerate(taps):
            dump[f"tap{i}"] = t.numpy()
        dump["router_logit"] = logit.numpy()
        feats, ds = m.vision_model.connector(last, taps, fine=fine)
        dump["image_features"] = feats.numpy()
        for i, d in enumerate(ds):
            dump[f"deepstack{i}"] = d.numpy()
        out = model(**inp, use_cache=False, logits_to_keep=1)
        dump["prefill_logits_last"] = out.logits[0, -1].numpy()
        dump["input_ids"] = np.array(ids, dtype=np.int64)

steps = []
class Timer:
    def __init__(self): self.t = None
tm = time.time()
from transformers import LogitsProcessor, LogitsProcessorList


class Clock(LogitsProcessor):
    def __call__(self, input_ids, scores):
        steps.append(time.time())
        return scores
with torch.inference_mode():
    gen = model.generate(**inp, max_new_tokens=a.max_new, do_sample=False,
                         logits_processor=LogitsProcessorList([Clock()]))
new = gen[0, len(ids):].tolist()
text = proc.decode(new, skip_special_tokens=False)
total = time.time() - tm
prefill = steps[0] - tm if steps else None
per_tok = (steps[-1] - steps[0]) / max(1, len(steps) - 1) if len(steps) > 1 else None
print(f"generated {len(new)} tokens in {total:.1f}s (prefill {prefill:.1f}s, {per_tok*1000:.0f} ms/token)")
print(text[:1500])
res = {"image": a.image, "prompt": a.prompt, "router_prob": prob, "fine": bool(fine),
       "tiles": int(inp["pixel_attention_mask"].sum()), "prompt_ids": ids, "generated_ids": new,
       "text": text, "seconds": total, "prefill_s": prefill, "ms_per_token": per_tok and per_tok * 1000,
       "max_new": a.max_new, "hit_cap": len(new) >= a.max_new}
if a.out:
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(res, ensure_ascii=False, indent=1))
if a.dump:
    Path(a.dump).parent.mkdir(parents=True, exist_ok=True)
    np.savez(a.dump, **dump)
