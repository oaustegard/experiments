
import json, os, subprocess, sys, time, threading
from pathlib import Path
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "transformers==5.23.0", "huggingface_hub>=1.0"], check=True)
QUANT = '"""Weight quantization schemes for Granite Docling V2 packs (codes times an fp16 scale, as the pack stores them).\n\napply_scheme(model, scheme) rewrites a GraniteDoclingForConditionalGeneration in place with the values a pack\nwould decode to and returns the bytes per part. Arithmetic follows whisper-pack/run/quant.py.\n\nScheme grammar: comma-separated part=spec, later entries override earlier ones.\n  parts  tab   token table, tied to the output head (stored once)\n         vis   vision encoder layer matrices (q, k, v, out, fc1, fc2) and the patch embedding\n         con   connector: projections, mlp_fc2, deepstack mergers (both routes)\n         dec   decoder layer matrices (q, k, v, o, gate, up, down)\n         all   tab + vis + con + dec\n  specs  bf16 (exact) | f16 | r<L> (one scale per row, codes in [-L, L]) | g<G>r<L> (one scale per G values)\nEverything else (norms, biases, the vision position table, the router) stays f32 in the pack\'s arithmetic\n(the pack stores them as f32 or exact bf16).\n"""\nfrom __future__ import annotations\n\nimport math\nimport re\n\nimport numpy as np\nimport torch\n\nPARTS = ("tab", "vis", "con", "dec")\n\n\ndef part_of(name: str):\n    if name == "model.text_model.embed_tokens.weight":\n        return "tab"\n    if name == "lm_head.weight":\n        return "tied"\n    if re.fullmatch(r"model\\.vision_model\\.encoder\\.layers\\.\\d+\\.(self_attn\\.\\w+_proj|mlp\\.fc[12])\\.weight", name):\n        return "vis"\n    if name == "model.vision_model.embeddings.patch_embedding.weight":\n        return "vis"\n    if re.fullmatch(r"model\\.vision_model\\.connector\\.(\\w+\\.)*(projection|mlp_fc2|linear_[12])\\.weight", name):\n        return "con"\n    if re.fullmatch(r"model\\.text_model\\.layers\\.\\d+\\.(self_attn\\.\\w_proj|mlp\\.\\w+_proj)\\.weight", name):\n        return "dec"\n    return None\n\n\ndef parse(scheme: str) -> dict:\n    spec = {p: "bf16" for p in PARTS}\n    if scheme in ("bf16", "f32"):\n        return spec\n    for item in scheme.split(","):\n        part, _, s = item.partition("=")\n        for p in (PARTS if part == "all" else (part,)):\n            if p not in spec:\n                raise ValueError(f"unknown part {p!r}")\n            spec[p] = s\n    return spec\n\n\ndef _f16(t):\n    return t.to(torch.float16).to(torch.float32)\n\n\ndef quantize(w: torch.Tensor, spec: str):\n    """(dequantized weight, info, codes, scales) for one tensor; rows are dim 0."""\n    n = w.numel()\n    if spec == "bf16":\n        return w, {"bytes": 2 * n, "bits": 16.0}, None, None\n    if spec == "f16":\n        return _f16(w), {"bytes": 2 * n, "bits": 16.0}, None, None\n    m = re.fullmatch(r"(?:g(\\d+))?r(\\d+)", spec)\n    if not m:\n        raise ValueError(f"bad spec {spec!r}")\n    group, L = (int(m[1]) if m[1] else None), int(m[2])\n    rows = w.shape[0]\n    flat = w.reshape(rows, -1).to(torch.float32)\n    g = flat.reshape(-1, group) if group else flat\n    amax = g.abs().amax(dim=1, keepdim=True).clamp_min(1e-12)\n    s = _f16(amax / L).clamp_min(6.1e-5)\n    c = torch.round(g / s).clamp_(-L, L)\n    deq = (c * s).reshape(w.shape)\n    counts = np.bincount((c.to(torch.int64) + L).flatten().numpy(), minlength=2 * L + 1)\n    p = counts[counts > 0] / counts.sum()\n    ent = float(-(p * np.log2(p)).sum())\n    return deq.to(w.dtype), {"bytes": math.ceil(ent * n / 8) + 2 * s.numel(), "bits": ent,\n                             "rel_err": float(((deq - w).norm() / w.norm()).item())}, c, s\n\n\n@torch.no_grad()\ndef apply_scheme(model, scheme: str) -> dict:\n    spec = parse(scheme)\n    out = {}\n    seen = set()\n    for name, p in model.named_parameters():\n        if id(p) in seen:\n            continue\n        seen.add(id(p))\n        part = part_of(name)\n        if part in (None, "tied"):\n            continue\n        deq, info, _, _ = quantize(p.data, spec[part])\n        p.data.copy_(deq)\n        d = out.setdefault(part, {"params": 0, "bytes": 0, "rel": []})\n        d["params"] += p.numel(); d["bytes"] += info["bytes"]; d["rel"].append(info.get("rel_err", 0.0))\n    for d in out.values():\n        d["rel"] = float(np.mean(d["rel"]))\n    return out\n'
Path("/kaggle/working/quant.py").write_text(QUANT)
sys.path.insert(0, "/kaggle/working")
from huggingface_hub import snapshot_download, list_repo_files, hf_hub_download
MODEL = snapshot_download("ibm-granite/granite-docling-v2-500m", allow_patterns=["*.json", "*.jinja", "*.safetensors"])
SPACE = "ibm-granite/granite-docling-v2-playground"
files = sorted(f for f in list_repo_files(SPACE, repo_type="space") if f.startswith("data/samples/"))
if 0:
    files = files[:0]
pages = [hf_hub_download(SPACE, f, repo_type="space") for f in files]
print("pages", len(pages), flush=True)
SCHEMES = ['bf16', 'all=r127,tab=r127', 'all=r63,tab=g32r7', 'all=r127,tab=g32r7', 'all=r63,tab=r127', 'vis=r63,con=r63,dec=r127,tab=r127', 'vis=r127,con=r127,dec=r63,tab=r127', 'all=r31,tab=r127']
MAXNEW = 4096

def worker(gpu, schemes):
    import torch
    from PIL import Image
    from transformers import AutoModelForImageTextToText, AutoProcessor
    import quant
    dev = f"cuda:{gpu}"
    proc = AutoProcessor.from_pretrained(MODEL)
    base = AutoModelForImageTextToText.from_pretrained(MODEL, dtype=torch.float32)
    orig = {k: v.clone() for k, v in base.state_dict().items()}
    out = Path(f"/kaggle/working/sweep-{gpu}.json")
    res = {}
    for scheme in schemes:
        base.load_state_dict(orig, strict=False)
        base.tie_weights()
        sizes = quant.apply_scheme(base, scheme)
        res.setdefault("_sizes", {})[scheme] = sizes
        model = base.to(dev).eval()
        for path in pages:
            name = Path(path).name
            image = Image.open(path).convert("RGB")
            msgs = [{"role": "user", "content": [{"type": "image", "image": image}, {"type": "text", "text": "<doclang>"}]}]
            prep = lambda fine: proc.apply_chat_template(msgs, add_generation_prompt=True, tokenize=True, return_dict=True,
                                                         return_tensors="pt", processor_kwargs={"fine_route": fine}).to(dev)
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
                r = {"ids": ids, "text": proc.decode(ids, skip_special_tokens=False), "fine": bool(fine), "router_prob": prob,
                      "prompt_len": int(inp["input_ids"].shape[1]), "seconds": time.time() - t0, "hit_cap": len(ids) >= MAXNEW}
            except Exception as e:
                r = {"error": repr(e)[:500], "seconds": time.time() - t0}
            res[f"{scheme}|{name}"] = r
            out.write_text(json.dumps(res, ensure_ascii=False))
            print(f"gpu{gpu} {scheme:24s} {name:40s} {len(r.get('ids', []))} tok {r['seconds']:.0f}s", flush=True)
            torch.cuda.empty_cache()
        base = model.to("cpu")

import torch
n = max(1, torch.cuda.device_count())
groups = [SCHEMES[i::n] for i in range(n)]
ts = [threading.Thread(target=worker, args=(g, groups[g])) for g in range(n)]
for t in ts: t.start()
for t in ts: t.join()
print("SWEEP_DONE", flush=True)
