"""Build the Kaggle job for the quantization sweep: run/kaggle/job.py with quant.py and the crop selection inlined.

    python3 run/make_kaggle.py --schemes "bf16;all=r127" --limit 6 --out run/kaggle/job.py

The job installs transformers 5.25.0, downloads PaddlePaddle/PaddleOCR-VL-1.8 and the OmniDocBench pages the
selection (run/odb_select.py) names, crops each element, and runs one worker per GPU, each taking schemes from the
list in turn. Every (scheme, crop) result is greedy output in fp32 with the crop's task prompt, written to
/kaggle/working/sweep-<gpu>.json as it finishes. Scoring against the ground truth happens locally (run/score.py).
"""
import argparse
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument("--schemes", required=True)
ap.add_argument("--selection", default=str(HERE.parent / "out" / "odb" / "selection.json"))
ap.add_argument("--limit", type=int, default=0, help="first N crops of each category only (0 = all)")
ap.add_argument("--out", required=True)
ap.add_argument("--workdir", default="/kaggle/working", help="where the job writes (Colab: /content)")
a = ap.parse_args()
quant = (HERE / "quant.py").read_text()
sel = json.loads(Path(a.selection).read_text())
if a.limit:
    seen = {}
    sel = [s for s in sel if seen.setdefault(s["category"], []).append(1) or len(seen[s["category"]]) <= a.limit]
crops = [{k: s[k] for k in ("id", "page", "task", "box")} for s in sel]
job = f'''
import json, os, subprocess, sys, time, threading
from pathlib import Path
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "transformers==5.25.0", "huggingface_hub>=1.0"], check=True)
QUANT = {quant!r}
Path("{a.workdir}/quant.py").write_text(QUANT)
sys.path.insert(0, "{a.workdir}")
from huggingface_hub import snapshot_download, hf_hub_download
from PIL import Image
MODEL = snapshot_download("PaddlePaddle/PaddleOCR-VL-1.8", allow_patterns=["*.json", "*.jinja", "*.safetensors", "tokenizer.model"])
CROPS = {crops!r}
IMAGES = {{}}
for c in CROPS:
    if c["page"] not in IMAGES:
        IMAGES[c["page"]] = Image.open(hf_hub_download("opendatalab/OmniDocBench", "images/" + c["page"], repo_type="dataset")).convert("RGB")
    c["image"] = IMAGES[c["page"]].crop(tuple(c["box"]))
print("crops", len(CROPS), "pages", len(IMAGES), flush=True)
SCHEMES = {a.schemes.split(";")!r}
PROMPTS = {{"ocr": "OCR:", "table": "Table Recognition:", "formula": "Formula Recognition:"}}
MAXNEW = {{"ocr": 768, "formula": 768, "table": 2048}}

def worker(gpu, schemes):
    import torch
    from transformers import AutoModelForImageTextToText, AutoProcessor
    import quant
    dev = f"cuda:{{gpu}}"
    proc = AutoProcessor.from_pretrained(MODEL, backend="pil")
    base = AutoModelForImageTextToText.from_pretrained(MODEL, dtype=torch.float32)
    base.generation_config.use_cache = True
    orig = {{k: v.clone() for k, v in base.state_dict().items()}}
    model = base.to(dev).eval()   # stays on the GPU: quantizing there keeps host RAM to the model plus one copy
    out = Path(f"{a.workdir}/sweep-{{gpu}}.json")
    res = json.loads(out.read_text()) if out.exists() else {{}}
    for scheme in schemes:
        if all(f"{{scheme}}|{{c['id']}}" in res for c in CROPS):
            print(f"gpu{{gpu}} SKIP {{scheme}} (done)", flush=True)
            continue
        model.load_state_dict(orig, strict=False)
        sizes = quant.apply_scheme(model, scheme)
        res.setdefault("_sizes", {{}})[scheme] = sizes
        torch.cuda.empty_cache()
        t_s = time.time()
        for c in CROPS:
            if f"{{scheme}}|{{c['id']}}" in res:
                continue
            msgs = [{{"role": "user", "content": [{{"type": "image", "image": c["image"]}}, {{"type": "text", "text": PROMPTS[c["task"]]}}]}}]
            t0 = time.time()
            try:
                inp = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt",
                                               processor_kwargs={{"images_kwargs": {{"size": {{"shortest_edge": 112896, "longest_edge": 1280 * 28 * 28}}}}}}).to(dev)
                model.model.rope_deltas = None
                with torch.inference_mode():
                    gen = model.generate(**inp, max_new_tokens=MAXNEW[c["task"]], do_sample=False)
                ids = gen[0, inp["input_ids"].shape[1]:].tolist()
                text = proc.decode(ids[:-1] if ids[-1:] == [proc.tokenizer.eos_token_id] else ids)
                r = {{"ids": ids, "text": text, "grid": inp["image_grid_thw"][0].tolist(), "seconds": time.time() - t0,
                      "hit_cap": len(ids) >= MAXNEW[c["task"]]}}
            except Exception as e:
                r = {{"error": repr(e)[:500], "seconds": time.time() - t0}}
            res[f"{{scheme}}|{{c['id']}}"] = r
            out.write_text(json.dumps(res, ensure_ascii=False))
            print(f"gpu{{gpu}} {{scheme:36s}} {{c['id']:24s}} {{len(r.get('ids', []))}} tok {{r['seconds']:.1f}}s", flush=True)
        print(f"gpu{{gpu}} SCHEME_DONE {{scheme}} {{time.time() - t_s:.0f}}s", flush=True)
        torch.cuda.empty_cache()

import torch
n = max(1, torch.cuda.device_count())
print("gpus", n, torch.cuda.is_available(), flush=True)
groups = [SCHEMES[i::n] for i in range(n)]
ts = [threading.Thread(target=worker, args=(g, groups[g])) for g in range(n)]
for t in ts: t.start()
for t in ts: t.join()
print("SWEEP_DONE", flush=True)
'''
Path(a.out).parent.mkdir(parents=True, exist_ok=True)
Path(a.out).write_text(job)
print(a.out, len(job), "crops", len(crops))
