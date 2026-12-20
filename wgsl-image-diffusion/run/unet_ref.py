"""Float64 torch reference for the WGSL U-Net trainer (web/train/unet.js).

  python3 -I run/unet_ref.py fixture --res 32 [--batch 2] [--seed 7]

Writes fixtures/unet<res>/{meta.json,data.bin}: random well-scaled weights for the real UNet (the init idea of
train/export.py fixture()), a small batch (x_t, t, conditioning as float weights over the nclass + 1 class rows),
the output v, the rectified-flow loss mse(v, eps - x0) and the gradient of the loss to every parameter, computed in
float64 from the f32-rounded parameters. data.bin is one f32 stream (sections listed in meta.json, offsets in
floats). meta.json also records torch float32's own error against float64 (forward, loss, per-tensor gradient
relative L2), the scale the WGSL check is judged against.
"""
from __future__ import annotations

import argparse
import copy
import json
import math
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "train"))
from model import UNet, TDIM, NCLASS  # noqa: E402


def temb_fn(t, dim=TDIM):
    half = dim // 2
    freqs = torch.exp(-math.log(10000.0) * torch.arange(half, dtype=t.dtype) / half)
    a = (t * 1000.0)[:, None] * freqs[None]
    return torch.cat([torch.cos(a), torch.sin(a)], dim=1)


class UNetW(UNet):
    """UNet whose conditioning input is float weights over the class rows (w @ cls.weight), in the dtype of t."""

    def embed(self, t, w):
        e = self.t2(F.silu(self.t1(temb_fn(t)))) + w @ self.cls.weight
        return F.silu(e)


def rel_l2(a, b):
    a = np.asarray(a, np.float64).ravel()
    b = np.asarray(b, np.float64).ravel()
    return float(np.linalg.norm(a - b) / max(np.linalg.norm(b), 1e-300))


def run(model, x, t, w, target):
    model.zero_grad()
    v = model(x, t, w)
    loss = F.mse_loss(v, target)
    loss.backward()
    return v.detach(), loss.detach(), {n: p.grad.detach().clone() for n, p in model.named_parameters()}


def fixture(res, batch, seed):
    torch.manual_seed(seed)
    m = UNetW().float().eval()
    with torch.no_grad():
        for name, p in m.named_parameters():
            if p.dim() > 1:
                p.copy_(torch.randn_like(p) / p[0].numel() ** 0.5)
            else:
                gain = name.endswith(("n1.weight", "n2.weight", "norm.weight", "n_out.weight"))
                p.copy_(0.1 * torch.randn_like(p) + (1.0 if gain else 0.0))
    g = torch.Generator().manual_seed(seed + 100)
    x0 = 0.5 * torch.randn(batch, 3, res, res, generator=g)
    eps = torch.randn(batch, 3, res, res, generator=g)
    t = torch.rand(batch, generator=g) * 0.9 + 0.05
    w = torch.rand(batch, NCLASS + 1, generator=g) ** 2
    w = w / w.sum(1, keepdim=True)
    xt = (1 - t)[:, None, None, None] * x0 + t[:, None, None, None] * eps
    target = eps - x0
    # float32 inputs are the ground truth; float64 runs from exactly those values
    xt, t, w, target = xt.float(), t.float(), w.float(), target.float()
    m64 = copy.deepcopy(m).double()
    v64, l64, g64 = run(m64, xt.double(), t.double(), w.double(), target.double())
    v32, l32, g32 = run(m, xt, t, w, target)
    names = [n for n, _ in m.named_parameters()]
    shapes = {n: list(p.shape) for n, p in m.named_parameters()}
    sections, chunks, off = {}, [], 0

    def put(key, arr):
        nonlocal off
        a = np.ascontiguousarray(np.asarray(arr, np.float32)).ravel()
        sections[key] = [off, int(a.size)]
        chunks.append(a)
        off += a.size

    for n, p in m.named_parameters():
        put("p:" + n, p.detach().numpy())
    put("x", xt.numpy()); put("t", t.numpy()); put("w", w.numpy())
    put("temb", temb_fn(t.double()).numpy()); put("target", target.numpy())
    put("v", v64.numpy()); put("loss", [l64.item()])
    for n in names:
        put("g:" + n, g64[n].numpy())
    out = HERE.parent / "fixtures" / f"unet{res}"
    out.mkdir(parents=True, exist_ok=True)
    np.concatenate(chunks).tofile(out / "data.bin")
    t32 = {n: rel_l2(g32[n].numpy(), g64[n].numpy()) for n in names}
    meta = {"res": res, "batch": batch, "seed": seed, "nclass": NCLASS, "names": names, "shapes": shapes, "sections": sections,
            "torch_f32": {"v": rel_l2(v32.numpy(), v64.numpy()), "loss": abs(l32.item() - l64.item()) / abs(l64.item()), "grads": t32}}
    (out / "meta.json").write_text(json.dumps(meta))
    worst = max(t32, key=t32.get)
    nparam = sum(int(np.prod(s)) for s in shapes.values())
    print(f"fixture unet{res}: {nparam/1e6:.2f}M params, batch {batch}, loss(f64) {l64.item():.9g}, |v| max {v64.abs().max():.3g}")
    print(f"torch f32 vs f64: v {meta['torch_f32']['v']:.2e}, loss {meta['torch_f32']['loss']:.2e}, worst grad {worst} {t32[worst]:.2e}")
    print(f"wrote {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["fixture"])
    ap.add_argument("--res", type=int, default=32)
    ap.add_argument("--batch", type=int, default=2)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    fixture(a.res, a.batch, a.seed)
