"""PyTorch reference for the MP discriminator (upsample.py's MPDisc) in the WGSL trainer's flat layout.

    python3 -I run/mpdisc_ref.py fixture    # float64 D forward/backward fixture -> fixtures/mpdisc/

Flat layout (web/mpdisc.js mpdiscLayout), every conv weight as the kit stores it, [Cin][K][K][Cout] (torch
weight.permute(1, 2, 3, 0)), in this order: inp, then per level i b{i}.c1, b{i}.c2, t{i}, then vec, out, and last
the scalar gain. The WGSL D takes its parameters as this flat f32 vector (the stored, centred, unit-rms weights).
Level count follows the input size: log2(res / 4) halvings, chans has one entry more than that.

The fixture's float64 forward is a functional port of upsample.py's MPDisc: the module itself casts weights and
activations to float32 (`.float()`, a float32 norm), so a float64 clone of it would not be float64.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from _lib.paths import experiment  # noqa: E402

sys.path.insert(0, str(experiment("wgsl-image-diffusion") / "train"))
import numpy as np  # noqa: E402
import torch  # noqa: E402
import torch.nn.functional as F  # noqa: E402
from upsample import MPDisc  # noqa: E402

HERE = Path(__file__).resolve().parents[1]
OUT = HERE / "fixtures" / "mpdisc"
FULL_CHANS = (32, 64, 128, 256, 256, 256, 256)


def disc_chans(res, chans=None):
    lv = int(round(math.log2(res / 4)))
    assert 4 * 2 ** lv == res and lv >= 1, f"D input size {res} is not 4 * 2^k"
    chans = tuple(chans) if chans else FULL_CHANS[:lv + 1]
    assert len(chans) == lv + 1, f"res {res} needs {lv + 1} channel entries, got {len(chans)}"
    return chans


def disc_modules(D):
    L = [("inp", D.inp)]
    for i, ((c1, c2), t) in enumerate(zip(D.blocks, D.trans)):
        L += [(f"b{i}.c1", c1), (f"b{i}.c2", c2), (f"t{i}", t)]
    return L + [("vec", D.vec), ("out", D.out)]


def disc_layout(D):
    out, o = [], 0
    for name, m in disc_modules(D):
        cout, cin, k, _ = m.weight.shape
        out.append({"name": name, "cin": cin, "k": k, "cout": cout, "offset": o, "size": m.weight.numel()})
        o += m.weight.numel()
    out.append({"name": "gain", "cin": 0, "k": 0, "cout": 0, "offset": o, "size": 1})
    return out, o + 1


def disc_flat(D, grads=False, dtype=torch.float32):
    g = (lambda t: t.grad) if grads else (lambda t: t.detach())
    parts = [g(m.weight).permute(1, 2, 3, 0).reshape(-1) for _, m in disc_modules(D)] + [g(D.gain).reshape(-1)]
    return torch.cat(parts).to(dtype)


def disc_from_flat(D, flat):
    o = 0
    with torch.no_grad():
        for _, m in disc_modules(D):
            cout, cin, k, _ = m.weight.shape
            n = m.weight.numel()
            m.weight.copy_(flat[o:o + n].reshape(cin, k, k, cout).permute(3, 0, 1, 2))
            o += n
        D.gain.copy_(flat[o])


# ---- float64 functional forward --------------------------------------------------------------------------
def _norm(x, dim, eps=1e-4):
    n = torch.linalg.vector_norm(x, dim=dim, keepdim=True)
    return x / (eps + n * math.sqrt(n.numel() / x.numel()))


def _conv(x, w, padding):
    w = w - w.mean(dim=[1, 2, 3], keepdim=True)
    w = _norm(w, [1, 2, 3]) / math.sqrt(w[0].numel())
    return F.conv2d(x, w, padding=padding)


def _lrelu(x, a=0.2):
    return F.leaky_relu(x, a) * math.sqrt(2 / (1 + a * a))


def _sum(a, b, t=0.3):
    return a.lerp(b, t) / math.sqrt((1 - t) ** 2 + t ** 2)


def disc_forward64(ws, gain, x):
    """ws: conv weights in disc_modules order [Cout, Cin, K, K] (float64), same math as MPDisc.forward."""
    h = _conv(x * 2, ws[0], 0)
    lv = (len(ws) - 3) // 3
    for i in range(lv):
        c1, c2, t = ws[1 + 3 * i:4 + 3 * i]
        h = _sum(h, _conv(_lrelu(_conv(_lrelu(h), c1, 1)), c2, 1))
        h = _conv(F.avg_pool2d(h, 2) * 2, t, 0)
    h = _lrelu(_conv(h, ws[-2], 0)).flatten(1)
    return gain * (h @ (_norm(ws[-1] - ws[-1].mean(dim=[1, 2, 3], keepdim=True), [1, 2, 3]) / math.sqrt(ws[-1][0].numel()))[:, :, 0, 0].t())[:, 0]


def cmd_fixture(res=64, n=2, seed=31, chans=None):
    OUT.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(seed)
    chans = disc_chans(res, chans)
    D = MPDisc(chans)
    g = torch.Generator().manual_seed(seed)
    # stored weights off the unit sphere, with a mean, so the normalisation's backward is exercised; f32-exact values
    with torch.no_grad():
        for _, m in disc_modules(D):
            sc = 0.5 + torch.rand(m.weight.shape[0], 1, 1, 1, generator=g) * 1.5
            m.weight.copy_((m.weight * sc + 0.3 * torch.randn(m.weight.shape[0], 1, 1, 1, generator=g)).float())
        D.gain.fill_(1.3)
    layout, total = disc_layout(D)
    flat = disc_flat(D)
    x = (torch.rand(n, 3, res, res, generator=g) * 2 - 1).float()
    dy = torch.randn(n, generator=g).float()
    ws = [m.weight.detach().double().requires_grad_(True) for _, m in disc_modules(D)]
    gain = D.gain.detach().double().requires_grad_(True)
    xd = x.double().requires_grad_(True)
    y = disc_forward64(ws, gain, xd)
    (y * dy.double()).sum().backward()
    # the float64 port against the module itself (float32): same function, rounding apart
    with torch.no_grad():
        y32 = D(x)
    port = ((y.detach() - y32.double()).abs().max() / y.detach().abs().max()).item()
    grad = torch.cat([w.grad.permute(1, 2, 3, 0).reshape(-1) for w in ws] + [gain.grad.reshape(1)])
    files = {"params.f32.bin": flat, "x.f32.bin": x, "dy.f32.bin": dy}
    for k, v in files.items():
        v.contiguous().numpy().tofile(OUT / k)
    y.detach().contiguous().numpy().tofile(OUT / "logits.f64.bin")
    xd.grad.contiguous().numpy().tofile(OUT / "dx.f64.bin")
    grad.contiguous().numpy().tofile(OUT / "grad.f64.bin")
    (OUT / "meta.json").write_text(json.dumps({"res": res, "n": n, "chans": list(chans), "seed": seed, "total": total,
                                               "layout": layout, "port_vs_f32_module_max_rel": port,
                                               "loss": "sum(logits * dy)"}, indent=1))
    print(f"wrote {OUT}: res {res} chans {chans} {total} params; f64 port vs f32 MPDisc max rel {port:.2e}")


if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] != "fixture":
        sys.exit(__doc__)
    cmd_fixture()
