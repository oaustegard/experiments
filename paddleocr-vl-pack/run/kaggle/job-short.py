
import json, os, subprocess, sys, time, threading
from pathlib import Path
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "transformers==5.25.0", "huggingface_hub>=1.0"], check=True)
QUANT = '"""Weight quantization schemes for PaddleOCR-VL-1.8 packs (integer codes times an fp16 scale, as a pack stores them).\n\napply_scheme(model, scheme) rewrites a PaddleOCRVLForConditionalGeneration in place with the values a pack would\ndecode to and returns bytes per part. Arithmetic follows docling-v2-pack/run/quant.py, plus padding so that grouped\ncodes never straddle a row (the pack pads K the same way).\n\nScheme grammar: comma-separated part=spec, later entries override earlier ones.\n  parts  tab   input token table (embed_tokens, 103,424 x 1,024)\n         head  output head (lm_head, untied, same shape)\n         vis   vision encoder layer matrices (q, k, v, out, fc1, fc2)\n         prj   projector linear_1 and linear_2\n         dec   decoder layer matrices (q, k, v, o, gate, up, down)\n         all   every part\n  specs  bf16 (exact) | f16 | r<L> (one scale per row, codes in [-L, L]) | g<G>r<L> (one scale per G values of a row)\nThe patch embedding, position table, norms and biases stay exact (bf16 values) in every pack.\n"""\nfrom __future__ import annotations\n\nimport math\nimport re\n\nimport numpy as np\nimport torch\n\nPARTS = ("tab", "head", "vis", "prj", "dec")\n\n\ndef part_of(name: str):\n    if name == "model.language_model.embed_tokens.weight":\n        return "tab"\n    if name == "lm_head.weight":\n        return "head"\n    if re.fullmatch(r"model\\.visual\\.vision_model\\.encoder\\.layers\\.\\d+\\.(self_attn\\.\\w+_proj|mlp\\.fc[12])\\.weight", name):\n        return "vis"\n    if re.fullmatch(r"model\\.projector\\.linear_[12]\\.weight", name):\n        return "prj"\n    if re.fullmatch(r"model\\.language_model\\.layers\\.\\d+\\.(self_attn\\.\\w_proj|mlp\\.\\w+_proj)\\.weight", name):\n        return "dec"\n    return None\n\n\ndef parse(scheme: str) -> dict:\n    spec = {p: "bf16" for p in PARTS}\n    if scheme in ("bf16", "f32"):\n        return spec\n    for item in scheme.split(","):\n        part, _, s = item.partition("=")\n        for p in (PARTS if part == "all" else (part,)):\n            if p not in spec:\n                raise ValueError(f"unknown part {p!r}")\n            spec[p] = s\n    return spec\n\n\ndef _f16(t):\n    return t.to(torch.float16).to(torch.float32)\n\n\ndef quantize(w: torch.Tensor, spec: str):\n    """(dequantized weight, info, codes, scales) for one 2-D tensor; rows are dim 0.\n\n    Grouped specs pad each row with zeros to a multiple of G first; codes and scales cover the padded row."""\n    n = w.numel()\n    if spec == "bf16":\n        return w, {"bytes": 2 * n, "bits": 16.0}, None, None\n    if spec == "f16":\n        return _f16(w), {"bytes": 2 * n, "bits": 16.0}, None, None\n    m = re.fullmatch(r"(?:g(\\d+))?r(\\d+)", spec)\n    if not m:\n        raise ValueError(f"bad spec {spec!r}")\n    group, L = (int(m[1]) if m[1] else None), int(m[2])\n    rows = w.shape[0]\n    flat = w.reshape(rows, -1).to(torch.float32)\n    K = flat.shape[1]\n    if group:\n        Kp = -(-K // group) * group\n        if Kp != K:\n            flat = torch.nn.functional.pad(flat, (0, Kp - K))\n        g = flat.reshape(-1, group)\n    else:\n        Kp, g = K, flat\n    amax = g.abs().amax(dim=1, keepdim=True).clamp_min(1e-12)\n    s = _f16(amax / L).clamp_min(6.1e-5)\n    c = torch.round(g / s).clamp_(-L, L)\n    deq = (c * s).reshape(rows, Kp)[:, :K].reshape(w.shape)\n    counts = np.bincount((c.to(torch.int64) + L).flatten().numpy(), minlength=2 * L + 1)\n    p = counts[counts > 0] / counts.sum()\n    ent = float(-(p * np.log2(p)).sum())\n    return deq.to(w.dtype), {"bytes": math.ceil(ent * n / 8) + 2 * s.numel(), "bits": ent,\n                             "rel_err": float(((deq - w).norm() / w.norm()).item())}, c.reshape(rows, Kp), s.reshape(rows, -1)\n\n\n@torch.no_grad()\ndef apply_scheme(model, scheme: str) -> dict:\n    spec = parse(scheme)\n    out = {}\n    seen = set()\n    for name, p in model.named_parameters():\n        if id(p) in seen:\n            continue\n        seen.add(id(p))\n        part = part_of(name)\n        if part is None or spec[part] == "bf16":\n            continue\n        deq, info, _, _ = quantize(p.data, spec[part])\n        p.data.copy_(deq)\n        d = out.setdefault(part, {"params": 0, "bytes": 0, "rel": []})\n        d["params"] += p.numel(); d["bytes"] += info["bytes"]; d["rel"].append(info.get("rel_err", 0.0))\n    for d in out.values():\n        d["rel"] = float(np.mean(d["rel"]))\n    return out\n'
Path("/kaggle/working/quant.py").write_text(QUANT)
sys.path.insert(0, "/kaggle/working")
from huggingface_hub import snapshot_download, hf_hub_download
from PIL import Image
MODEL = snapshot_download("PaddlePaddle/PaddleOCR-VL-1.8", allow_patterns=["*.json", "*.jinja", "*.safetensors", "tokenizer.model"])
CROPS = [{'id': 'text_block-000', 'page': 'exam_paper_en-file-putnam-archive_2000_Solutions_2000s_page_002.png', 'task': 'ocr', 'box': [216, 1720, 541, 1753]}, {'id': 'text_block-001', 'page': 'newspaper_Chicago Tribune_0801@magazinesclubnew_page_032.png', 'task': 'ocr', 'box': [1317, 1769, 1696, 2129]}, {'id': 'title-040', 'page': 'book_en_国外数学教材-非数学专业教材-线性代数-Gilbert Strang—Linear Algebra and Its Applications 4e_0451.png', 'task': 'ocr', 'box': [237, 868, 513, 913]}, {'id': 'title-041', 'page': 'jiaocaineedrop_jiaocai_needrop_en_1564.jpg', 'task': 'ocr', 'box': [1705, 1181, 2201, 1232]}, {'id': 'equation_isolated-050', 'page': 'page-f6ad0f1c-acb7-43c0-b08d-5606ca82fc1b.png', 'task': 'formula', 'box': [719, 1270, 1484, 1348]}, {'id': 'equation_isolated-051', 'page': 'book_en_国外数学教材-非数学专业教材-线性代数-Gilbert Strang—Linear Algebra and Its Applications 4e_0035.png', 'task': 'formula', 'box': [547, 1031, 1193, 1079]}, {'id': 'table-075', 'page': 'scihub_bloodadvances.2019030924.pdf_3.jpg', 'task': 'table', 'box': [102, 227, 1553, 528]}, {'id': 'table-076', 'page': 'page-423cdc11-af52-4e41-8feb-a40741b15855.png', 'task': 'table', 'box': [182, 1279, 1397, 1947]}]
IMAGES = {}
for c in CROPS:
    if c["page"] not in IMAGES:
        IMAGES[c["page"]] = Image.open(hf_hub_download("opendatalab/OmniDocBench", "images/" + c["page"], repo_type="dataset")).convert("RGB")
    c["image"] = IMAGES[c["page"]].crop(tuple(c["box"]))
print("crops", len(CROPS), "pages", len(IMAGES), flush=True)
SCHEMES = ['bf16', 'all=g32r7']
PROMPTS = {"ocr": "OCR:", "table": "Table Recognition:", "formula": "Formula Recognition:"}
MAXNEW = {"ocr": 768, "formula": 768, "table": 2048}

def worker(gpu, schemes):
    import torch
    from transformers import AutoModelForImageTextToText, AutoProcessor
    import quant
    dev = f"cuda:{gpu}"
    proc = AutoProcessor.from_pretrained(MODEL, backend="pil")
    base = AutoModelForImageTextToText.from_pretrained(MODEL, dtype=torch.float32)
    base.generation_config.use_cache = True
    orig = {k: v.clone() for k, v in base.state_dict().items()}
    out = Path(f"/kaggle/working/sweep-{gpu}.json")
    res = {}
    for scheme in schemes:
        base.load_state_dict(orig, strict=False)
        sizes = quant.apply_scheme(base, scheme)
        res.setdefault("_sizes", {})[scheme] = sizes
        model = base.to(dev).eval()
        t_s = time.time()
        for c in CROPS:
            msgs = [{"role": "user", "content": [{"type": "image", "image": c["image"]}, {"type": "text", "text": PROMPTS[c["task"]]}]}]
            t0 = time.time()
            try:
                inp = proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True, return_tensors="pt",
                                               processor_kwargs={"images_kwargs": {"size": {"shortest_edge": 112896, "longest_edge": 1280 * 28 * 28}}}).to(dev)
                model.model.rope_deltas = None
                with torch.inference_mode():
                    gen = model.generate(**inp, max_new_tokens=MAXNEW[c["task"]], do_sample=False)
                ids = gen[0, inp["input_ids"].shape[1]:].tolist()
                text = proc.decode(ids[:-1] if ids[-1:] == [proc.tokenizer.eos_token_id] else ids)
                r = {"ids": ids, "text": text, "grid": inp["image_grid_thw"][0].tolist(), "seconds": time.time() - t0,
                      "hit_cap": len(ids) >= MAXNEW[c["task"]]}
            except Exception as e:
                r = {"error": repr(e)[:500], "seconds": time.time() - t0}
            res[f"{scheme}|{c['id']}"] = r
            out.write_text(json.dumps(res, ensure_ascii=False))
            print(f"gpu{gpu} {scheme:36s} {c['id']:24s} {len(r.get('ids', []))} tok {r['seconds']:.1f}s", flush=True)
        print(f"gpu{gpu} SCHEME_DONE {scheme} {time.time() - t_s:.0f}s", flush=True)
        torch.cuda.empty_cache()
        base = model.to("cpu")

import torch
n = max(1, torch.cuda.device_count())
print("gpus", n, torch.cuda.is_available(), flush=True)
groups = [SCHEMES[i::n] for i in range(n)]
ts = [threading.Thread(target=worker, args=(g, groups[g])) for g in range(n)]
for t in ts: t.start()
for t in ts: t.join()
print("SWEEP_DONE", flush=True)
