"""Export LPIPS (alex, v0.1) weights for the kit's train/lpips.js, and a float64 torch fixture.

    python3 -I run/lpips_ref.py

Writes fixtures/lpips/:
  alex_weights.bin   flat f32: conv1..conv5 each as weight [Cin][K][K][Cout] then bias [Cout], then the five
                     lpips linear layers (1x1 conv, no bias) as [C] vectors
  alex_layout.json   name, shapes, element offsets of every tensor, plus the ScalingLayer shift/scale
  pairs.npz          x [2,3,256,256] (s256 holdout images in [-1,1]), y (bicubic up of s64, clamped to [-1,1]), as f32
  x.f32.bin, y.f32.bin  the same two arrays as raw little-endian f32
  fixture.json/.bin  float64 torch LPIPS value per pair and d value / d x, d value / d y (f64 .bin: grad_x, grad_y)
Holdout = default_rng(0).permutation(15803)[:500] as in upsample.py; the first two pairs are used.
"""
from __future__ import annotations

import json
from pathlib import Path

import lpips
import numpy as np
import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parents[1]
OUT = HERE / "fixtures" / "lpips"
NPZ = Path("/tmp/claude-0/s/212859057441/scratchpad/wid/afhq256.npz")
NPAIR = 2


def load_lpips():
    _load = torch.load
    torch.load = lambda *a, **k: _load(*a, **{**k, "weights_only": False})
    try:
        return lpips.LPIPS(net="alex", version="0.1", verbose=False).eval()
    finally:
        torch.load = _load


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    lp = load_lpips()
    convs = [m for m in lp.net.modules() if isinstance(m, torch.nn.Conv2d)]
    assert len(convs) == 5 and len(lp.lins) == 5
    chunks, layout, off = [], [], 0

    def add(name, t, shape):
        nonlocal off
        a = t.detach().cpu().numpy().astype("<f4").ravel()
        layout.append({"name": name, "shape": shape, "offset": off, "size": int(a.size)})
        chunks.append(a)
        off += a.size

    for i, m in enumerate(convs):
        w = m.weight  # [Cout, Cin, K, K] -> [Cin][K][K][Cout]
        co, ci, k, _ = w.shape
        add(f"conv{i + 1}.weight", w.permute(1, 2, 3, 0), [ci, k, k, co])
        layout[-1].update(stride=m.stride[0], pad=m.padding[0], cin=ci, cout=co, k=k)
        add(f"conv{i + 1}.bias", m.bias, [co])
    for i, l in enumerate(lp.lins):
        w = l.model[-1].weight  # [1, C, 1, 1]
        add(f"lin{i + 1}.weight", w.reshape(-1), [w.shape[1]])
    (OUT / "alex_weights.bin").write_bytes(np.concatenate(chunks).tobytes())
    sc = lp.scaling_layer
    (OUT / "alex_layout.json").write_text(json.dumps({
        "net": "alex", "version": "0.1", "total": off, "tensors": layout,
        "shift": sc.shift.flatten().tolist(), "scale": sc.scale.flatten().tolist(),
        "pools": [0, 1, 1, 0, 0], "note": "relu1..relu5 feed the linear layers; maxpool 3x3 s2 before conv2 and conv3"}, indent=1))

    d = np.load(NPZ)
    idx = np.random.default_rng(0).permutation(len(d["s64"]))[:500][:NPAIR]
    x = torch.from_numpy(d["s256"][idx]).permute(0, 3, 1, 2).double() / 127.5 - 1
    lo = torch.from_numpy(d["s64"][idx]).permute(0, 3, 1, 2).double() / 127.5 - 1
    y = F.interpolate(lo, scale_factor=4, mode="bicubic", align_corners=False).clamp(-1, 1)
    np.savez(OUT / "pairs.npz", x=x.float().numpy(), y=y.float().numpy(), idx=idx)
    x.float().numpy().astype("<f4").tofile(OUT / "x.f32.bin")      # the same pairs as raw f32, for web/lpips_check.js
    y.float().numpy().astype("<f4").tofile(OUT / "y.f32.bin")

    lp = lp.double()
    vals, gx, gy = [], [], []
    for i in range(NPAIR):
        a = x[i:i + 1].clone().requires_grad_(True)
        b = y[i:i + 1].clone().requires_grad_(True)
        v = lp(a, b).sum()
        v.backward()
        vals.append(v.item())
        gx.append(a.grad.numpy()[0])
        gy.append(b.grad.numpy()[0])
    np.concatenate([np.stack(gx).ravel(), np.stack(gy).ravel()]).astype("<f8").tofile(OUT / "fixture.bin")
    (OUT / "fixture.json").write_text(json.dumps({
        "value": vals, "idx": idx.tolist(), "shape": [NPAIR, 3, 256, 256], "dtype": "f64",
        "bin": "grad_x [2,3,256,256] then grad_y, little-endian f64; inputs in pairs.npz (x, y)",
        "grad_x_maxabs": float(np.abs(gx).max())}, indent=1))
    print("values", vals, "weights", off, "floats")


if __name__ == "__main__":
    main()
