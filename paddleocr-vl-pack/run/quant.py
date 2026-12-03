"""Weight quantization schemes for PaddleOCR-VL-1.8 packs (integer codes times an fp16 scale, as a pack stores them).

apply_scheme(model, scheme) rewrites a PaddleOCRVLForConditionalGeneration in place with the values a pack would
decode to and returns bytes per part. Arithmetic follows docling-v2-pack/run/quant.py, plus padding so that grouped
codes never straddle a row (the pack pads K the same way).

Scheme grammar: comma-separated part=spec, later entries override earlier ones.
  parts  tab   input token table (embed_tokens, 103,424 x 1,024)
         head  output head (lm_head, untied, same shape)
         vis   vision encoder layer matrices (q, k, v, out, fc1, fc2)
         prj   projector linear_1 and linear_2
         dec   decoder layer matrices (q, k, v, o, gate, up, down)
         all   every part
  specs  bf16 (exact) | f16 | r<L> (one scale per row, codes in [-L, L]) | g<G>r<L> (one scale per G values of a row)
The patch embedding, position table, norms and biases stay exact (bf16 values) in every pack.
"""
from __future__ import annotations

import math
import re

import numpy as np
import torch

PARTS = ("tab", "head", "vis", "prj", "dec")


def part_of(name: str):
    if name == "model.language_model.embed_tokens.weight":
        return "tab"
    if name == "lm_head.weight":
        return "head"
    if re.fullmatch(r"model\.visual\.vision_model\.encoder\.layers\.\d+\.(self_attn\.\w+_proj|mlp\.fc[12])\.weight", name):
        return "vis"
    if re.fullmatch(r"model\.projector\.linear_[12]\.weight", name):
        return "prj"
    if re.fullmatch(r"model\.language_model\.layers\.\d+\.(self_attn\.\w_proj|mlp\.\w+_proj)\.weight", name):
        return "dec"
    return None


def parse(scheme: str) -> dict:
    spec = {p: "bf16" for p in PARTS}
    if scheme in ("bf16", "f32"):
        return spec
    for item in scheme.split(","):
        part, _, s = item.partition("=")
        for p in (PARTS if part == "all" else (part,)):
            if p not in spec:
                raise ValueError(f"unknown part {p!r}")
            spec[p] = s
    return spec


def _f16(t):
    return t.to(torch.float16).to(torch.float32)


def quantize(w: torch.Tensor, spec: str):
    """(dequantized weight, info, codes, scales) for one 2-D tensor; rows are dim 0.

    Grouped specs pad each row with zeros to a multiple of G first; codes and scales cover the padded row."""
    n = w.numel()
    if spec == "bf16":
        return w, {"bytes": 2 * n, "bits": 16.0}, None, None
    if spec == "f16":
        return _f16(w), {"bytes": 2 * n, "bits": 16.0}, None, None
    m = re.fullmatch(r"(?:g(\d+))?r(\d+)", spec)
    if not m:
        raise ValueError(f"bad spec {spec!r}")
    group, L = (int(m[1]) if m[1] else None), int(m[2])
    rows = w.shape[0]
    flat = w.reshape(rows, -1).to(torch.float32)
    K = flat.shape[1]
    if group:
        Kp = -(-K // group) * group
        if Kp != K:
            flat = torch.nn.functional.pad(flat, (0, Kp - K))
        g = flat.reshape(-1, group)
    else:
        Kp, g = K, flat
    amax = g.abs().amax(dim=1, keepdim=True).clamp_min(1e-12)
    s = _f16(amax / L).clamp_min(6.1e-5)
    c = torch.round(g / s).clamp_(-L, L)
    deq = (c * s).reshape(rows, Kp)[:, :K].reshape(w.shape)
    counts = torch.bincount((c.to(torch.int64) + L).flatten(), minlength=2 * L + 1).cpu().numpy()
    p = counts[counts > 0] / counts.sum()
    ent = float(-(p * np.log2(p)).sum())
    return deq.to(w.dtype), {"bytes": math.ceil(ent * n / 8) + 2 * s.numel(), "bits": ent,
                             "rel_err": float(((deq - w).norm() / w.norm()).item())}, c.reshape(rows, Kp), s.reshape(rows, -1)


@torch.no_grad()
def apply_scheme(model, scheme: str) -> dict:
    spec = parse(scheme)
    out = {}
    seen = set()
    for name, p in model.named_parameters():
        if id(p) in seen:
            continue
        seen.add(id(p))
        part = part_of(name)
        if part is None or spec[part] == "bf16":
            continue
        deq, info, _, _ = quantize(p.data, spec[part])
        p.data.copy_(deq)
        d = out.setdefault(part, {"params": 0, "bytes": 0, "rel": []})
        d["params"] += p.numel(); d["bytes"] += info["bytes"]; d["rel"].append(info.get("rel_err", 0.0))
    for d in out.values():
        d["rel"] = float(np.mean(d["rel"]))
    return out
