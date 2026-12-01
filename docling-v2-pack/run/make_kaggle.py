"""Build the Kaggle job for the quantization sweep: run/kaggle/job.py with quant.py inlined.

    python3 run/make_kaggle.py --schemes "bf16;all=r63,tab=g32r7" --pages 2 --out run/kaggle/job.py

The job installs transformers 5.23.0, downloads the model and the playground Space's sample pages, and runs one
worker per GPU, each taking schemes from the list in turn. Each (scheme, page) result is greedy DocLang output in
fp32, written to /kaggle/working/sweep-<i>.json as it finishes.
"""
import argparse
from pathlib import Path

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument("--schemes", required=True)
ap.add_argument("--pages", type=int, default=0, help="first N sample pages only (0 = all)")
ap.add_argument("--max-new", type=int, default=4096)
ap.add_argument("--out", required=True)
a = ap.parse_args()
quant = (HERE / "quant.py").read_text()
job = f'''
import json, os, subprocess, sys, time, threading
from pathlib import Path
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "transformers==5.23.0", "huggingface_hub>=1.0"], check=True)
QUANT = {quant!r}
Path("/kaggle/working/quant.py").write_text(QUANT)
sys.path.insert(0, "/kaggle/working")
from huggingface_hub import snapshot_download, list_repo_files, hf_hub_download
MODEL = snapshot_download("ibm-granite/granite-docling-v2-500m", allow_patterns=["*.json", "*.jinja", "*.safetensors"])
SPACE = "ibm-granite/granite-docling-v2-playground"
files = sorted(f for f in list_repo_files(SPACE, repo_type="space") if f.startswith("data/samples/"))
if {a.pages}:
    files = files[:{a.pages}]
pages = [hf_hub_download(SPACE, f, repo_type="space") for f in files]
print("pages", len(pages), flush=True)
SCHEMES = {a.schemes.split(";")!r}
MAXNEW = {a.max_new}

def worker(gpu, schemes):
    import torch
    from PIL import Image
    from transformers import AutoModelForImageTextToText, AutoProcessor
    import quant
    dev = f"cuda:{{gpu}}"
    proc = AutoProcessor.from_pretrained(MODEL)
    base = AutoModelForImageTextToText.from_pretrained(MODEL, dtype=torch.float32)
    orig = {{k: v.clone() for k, v in base.state_dict().items()}}
    out = Path(f"/kaggle/working/sweep-{{gpu}}.json")
    res = {{}}
    for scheme in schemes:
        base.load_state_dict(orig, strict=False)
        base.tie_weights()
        sizes = quant.apply_scheme(base, scheme)
        res.setdefault("_sizes", {{}})[scheme] = sizes
        model = base.to(dev).eval()
        for path in pages:
            name = Path(path).name
            image = Image.open(path).convert("RGB")
            msgs = [{{"role": "user", "content": [{{"type": "image", "image": image}}, {{"type": "text", "text": "<doclang>"}}]}}]
            prep = lambda fine: proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True,
                                                         return_tensors="pt", processor_kwargs={{"fine_route": fine}}).to(dev)
            t0 = time.time()
            try:
                inp = prep(False)
                with torch.inference_mode():
                    m = model.model
                    last, _ = m.vision_model.encode(inp["pixel_values"][inp["pixel_attention_mask"]])
                    prob = float(torch.sigmoid(m.density_router(last, torch.zeros(last.shape[0], dtype=torch.long, device=dev), 1))[0])
                    fine = prob >= model.config.density_router_threshold
                    if fine:
                        inp = prep(True)
                    gen = model.generate(**inp, max_new_tokens=MAXNEW, do_sample=False)
                ids = gen[0, inp["input_ids"].shape[1]:].tolist()
                r = {{"ids": ids, "text": proc.decode(ids, skip_special_tokens=False), "fine": bool(fine), "router_prob": prob,
                      "prompt_len": int(inp["input_ids"].shape[1]), "seconds": time.time() - t0, "hit_cap": len(ids) >= MAXNEW}}
            except Exception as e:
                r = {{"error": repr(e)[:500], "seconds": time.time() - t0}}
            res[f"{{scheme}}|{{name}}"] = r
            out.write_text(json.dumps(res, ensure_ascii=False))
            print(f"gpu{{gpu}} {{scheme:24s}} {{name:40s}} {{len(r.get('ids', []))}} tok {{r['seconds']:.0f}}s", flush=True)
            torch.cuda.empty_cache()
        base = model.to("cpu")

import torch
n = max(1, torch.cuda.device_count())
groups = [SCHEMES[i::n] for i in range(n)]
ts = [threading.Thread(target=worker, args=(g, groups[g])) for g in range(n)]
for t in ts: t.start()
for t in ts: t.join()
print("SWEEP_DONE", flush=True)
'''
Path(a.out).write_text(job)
print(a.out, len(job))
