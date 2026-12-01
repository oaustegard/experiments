"""Greedy DocLang output of each sample page under each weight scheme, against the unquantized model.

    python3 run/sweep.py --schemes "bf16;all=r63,tab=g32r7;..." --pages DIR --out results/sweep.json [--max-new 4096]

Each (page, scheme) result is checkpointed into --out as it finishes; a rerun skips the ones present.
Metric per page: 1 - normalized Levenshtein distance between the scheme's text and the bf16 text (character
level), the length of the identical token prefix, and whether generation hit the token cap.
"""
import argparse
import json
import os
import sys
import time
from pathlib import Path

import torch
from PIL import Image
from transformers import AutoModelForImageTextToText, AutoProcessor

sys.path.insert(0, str(Path(__file__).resolve().parent))
import quant

HF = Path("/home/user/hf")


def lev(a, b):
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--schemes", required=True)
    ap.add_argument("--pages", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--max-new", type=int, default=4096)
    ap.add_argument("--threads", type=int, default=3)
    a = ap.parse_args()
    torch.set_num_threads(a.threads)
    out = Path(a.out)
    res = json.loads(out.read_text()) if out.exists() else {}
    proc = AutoProcessor.from_pretrained(HF)
    model = AutoModelForImageTextToText.from_pretrained(HF, dtype=torch.float32).eval()
    orig = {k: v.clone() for k, v in model.state_dict().items()}
    pages = sorted(p for p in Path(a.pages).iterdir() if p.suffix in (".png", ".jpg"))
    for scheme in a.schemes.split(";"):
        model.load_state_dict(orig, strict=False)
        model.tie_weights()
        sizes = quant.apply_scheme(model, scheme)
        res.setdefault("_sizes", {})[scheme] = sizes
        for page in pages:
            key = f"{scheme}|{page.name}"
            if key in res:
                continue
            image = Image.open(page).convert("RGB")
            msgs = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": "<doclang>"}]}]
            prep = lambda fine, msgs=msgs: proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True,
                                                         return_tensors="pt", processor_kwargs={"fine_route": fine})
            t0 = time.time()
            inp = prep(False)
            with torch.inference_mode():
                fine = bool(model.model.predict_fine_route(inp["pixel_values"], inp["pixel_attention_mask"])[0])
                m = model.model
                last, _ = m.vision_model.encode(inp["pixel_values"][inp["pixel_attention_mask"]])
                prob = float(torch.sigmoid(m.density_router(last, torch.zeros(last.shape[0], dtype=torch.long), 1))[0])
                if fine:
                    inp = prep(True)
                gen = model.generate(**inp, max_new_tokens=a.max_new, do_sample=False)
            ids = gen[0, inp["input_ids"].shape[1]:].tolist()
            text = proc.decode(ids, skip_special_tokens=False)
            r = {"ids": ids, "text": text, "fine": fine, "router_prob": prob, "prompt_len": int(inp["input_ids"].shape[1]),
                 "seconds": time.time() - t0, "hit_cap": len(ids) >= a.max_new}
            ref = res.get(f"bf16|{page.name}")
            if ref and scheme != "bf16":
                d = lev(ref["text"], text)
                r["ned_sim"] = 1 - d / max(1, len(ref["text"]), len(text))
                pre = 0
                for x, y in zip(ref["ids"], ids):
                    if x != y:
                        break
                    pre += 1
                r["same_prefix"] = pre
                r["same_all"] = ref["ids"] == ids
            res[key] = r
            tmp = out.with_suffix(".tmp")
            tmp.write_text(json.dumps(res, ensure_ascii=False))
            os.replace(tmp, out)
            print(f"{scheme:28s} {page.name:28s} {len(ids):5d} tok {r['seconds']:6.0f}s fine={fine} p={prob:.3f}"
                  + (f" sim={r['ned_sim']:.4f} prefix={r['same_prefix']}" if "ned_sim" in r else ""), flush=True)


main()
