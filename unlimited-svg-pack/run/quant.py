"""Weight quantization schemes for Unlimited-SVG packs (integer codes times an fp16 scale, as a pack stores them).

Arithmetic is paddleocr-vl-pack/run/quant.py's, unchanged, so packs and fake-quant references agree bit for bit:
a row is zero-padded to a multiple of G, each group of G gets scale s = fp16(amax / L) (clamped to >= 6.1e-5),
codes c = clamp(round(w / s), -L, L), and the dequantized weight is c * s computed in float32.

Scheme grammar: comma-separated part=spec, later entries override earlier ones.
  parts  tab     input token table (model.embed_tokens, 129,280 x 1,280)
         head    output head (lm_head, untied, same shape)
         sam     SAM ViT-B matrices: blocks.*.attn.qkv / attn.proj / mlp.lin1 / mlp.lin2, and the convs
                 patch_embed.proj, neck.0, neck.2, net_2, net_3 (a conv weight [Cout, Cin, kh, kw] is the
                 matrix [Cout, Cin*kh*kw], in PyTorch's flatten order)
         clip    CLIP-L matrices: transformer.layers.*.self_attn.qkv_proj / out_proj / mlp.fc1 / mlp.fc2
         prj     projector.layers (2,048 -> 1,280)
         attn    decoder q/k/v/o
         dense   layer 0's dense MLP (gate/up/down, 6,848 wide)
         shared  layers 1-11 shared experts (gate/up/down, 1,792 wide)
         exp     layers 1-11 routed experts (64 per layer, gate/up/down, 896 wide) -- 2.42B of the 3.33B params
         all     every part
  specs  bf16 (exact) | f16 | r<L> (one scale per row, codes in [-L, L]) | g<G>r<L> (one scale per G values of a row)
Exact in every pack (stored as float32 holding the bf16 values): the router (mlp.gate.weight), all norms, biases,
SAM pos_embed and rel_pos_h/w, CLIP class/position embeddings, image_newline, view_seperator. CLIP's
embeddings.patch_embedding is never used by the model (SAM features replace CLIP's patch embedding) -- verify, and
leave it out of packs if so.
"""
from __future__ import annotations

import math
import re

import numpy as np
import torch

PARTS = ("tab", "head", "sam", "clip", "prj", "attn", "dense", "shared", "exp")

_RULES = [
    (r"model\.embed_tokens\.weight", "tab"),
    (r"lm_head\.weight", "head"),
    (r"model\.sam_model\.blocks\.\d+\.(attn\.(qkv|proj)|mlp\.lin[12])\.weight", "sam"),
    (r"model\.sam_model\.(patch_embed\.proj|neck\.[02]|net_[23])\.weight", "sam"),
    (r"model\.vision_model\.transformer\.layers\.\d+\.(self_attn\.(qkv_proj|out_proj)|mlp\.fc[12])\.weight", "clip"),
    (r"model\.projector\.layers\.weight", "prj"),
    (r"model\.layers\.\d+\.self_attn\.[qkvo]_proj\.weight", "attn"),
    (r"model\.layers\.0\.mlp\.(gate|up|down)_proj\.weight", "dense"),
    (r"model\.layers\.\d+\.mlp\.shared_experts\.(gate|up|down)_proj\.weight", "shared"),
    (r"model\.layers\.\d+\.mlp\.experts\.\d+\.(gate|up|down)_proj\.weight", "exp"),
]


def part_of(name: str):
    """Scheme part of a checkpoint tensor name, or None for tensors every pack keeps exact."""
    for pat, part in _RULES:
        if re.fullmatch(pat, name):
            return part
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


def codes(w: torch.Tensor, spec: str):
    """(codes int8 [rows, Kp], scales float32 [rows, Kp/G or 1] holding fp16 values, K, info) for a quantized spec.

    w is any tensor whose dim 0 is the output rows; it is flattened to [rows, K]. Kp = K rounded up to G."""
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
    n = w.numel()
    counts = torch.bincount((c.to(torch.int64) + L).flatten(), minlength=2 * L + 1).cpu().numpy()
    p = counts[counts > 0] / counts.sum()
    ent = float(-(p * np.log2(p)).sum())
    info = {"bytes": math.ceil(ent * n / 8) + 2 * s.numel(), "bits": ent, "L": L, "G": group}
    return c.to(torch.int8).reshape(rows, Kp), s.reshape(rows, -1), K, info


def dequant(c: torch.Tensor, s: torch.Tensor, K: int, shape) -> torch.Tensor:
    """float32 weight of the given shape from codes() output (exactly what the engine computes)."""
    rows, Kp = c.shape
    G = Kp // s.shape[1]
    w = (c.to(torch.float32).reshape(rows, -1, G) * s.reshape(rows, -1, 1)).reshape(rows, Kp)[:, :K]
    return w.reshape(shape)


def quantize(w: torch.Tensor, spec: str):
    """(dequantized float32 weight, info) for one tensor under spec; bf16/f16 return the (rounded) weight."""
    if spec == "bf16":
        return w.to(torch.float32), {"bytes": 2 * w.numel(), "bits": 16.0}
    if spec == "f16":
        return _f16(w), {"bytes": 2 * w.numel(), "bits": 16.0}
    c, s, K, info = codes(w, spec)
    deq = dequant(c, s, K, w.shape)
    info["rel_err"] = float(((deq - w.float()).norm() / w.float().norm()).item())
    return deq, info
