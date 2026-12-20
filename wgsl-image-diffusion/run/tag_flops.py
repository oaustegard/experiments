"""Kernel-level FLOP count of one tag-trainer step (web/train/unet.js: forward + backward + AdamW/EMA), to predict the time on a GPU.

  python3 -I run/tag_flops.py [--res 64] [--bs 64]            analytic, from train/model.py layout() as the WGSL graph runs it
  python3 -I run/tag_flops.py --torch-check                   also count torch's own forward FLOPs at batch 2 and compare

A multiply-add is 2 FLOPs. Convolution backward = dx + dw = 2x the forward; the attention kernels (kit kernels.js attn, attn_bq,
attn_bkv) recompute the scores in each backward kernel: forward 4 S^2 c (QK^T, PV), attn_bq 6 S^2 c (scores, dP, dQ), attn_bkv 8 S^2 c
(scores, dP, dV, dK). Linear (emb, t1, t2, cls) forward + 2x backward. GroupNorm, SiLU, FiLM, concat and the optimizer are memory-bound
elementwise work and are counted separately (bytes, not FLOPs).
"""
import argparse
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "train"))
from model import layout, EMB, TDIM  # noqa: E402


def count(res, bs):
    r = res
    skips = {}
    cur = (3, r)
    conv = {"fwd": 0}
    attn_fwd = attn_bwd = lin = 0
    detail = {"conv": 0, "attn_proj": 0}

    def cv(cin, cout, k, h, w, stride=1):
        return 2 * bs * (h // stride) * (w // stride) * cin * cout * k * k

    for kind, name, cin, cout in layout():
        c, r = cur
        if kind == "conv_in":
            detail["conv"] += cv(cin, cout, 3, r, r); cur = (cout, r)
        elif kind == "res":
            detail["conv"] += cv(cin, cout, 3, r, r) + cv(cout, cout, 3, r, r) + (cv(cin, cout, 1, r, r) if cin != cout else 0)
            lin += 2 * bs * EMB * 2 * cout
            cur = (cout, r)
        elif kind == "attn":
            S = r * r
            detail["attn_proj"] += cv(cout, 3 * cout, 1, r, r) + cv(cout, cout, 1, r, r)
            attn_fwd += 4 * bs * S * S * cout
            attn_bwd += 14 * bs * S * S * cout
        elif kind == "skip":
            skips[name] = (c, r)
        elif kind == "down":
            detail["conv"] += cv(cin, cout, 3, r, r, stride=2); cur = (cout, r // 2)
        elif kind == "upcat":
            sc, sr = skips[name]; cur = (c + sc, sr)
        elif kind == "out":
            detail["conv"] += cv(cin, cout, 3, r, r)
    lin += 2 * bs * (TDIM * EMB + EMB * EMB + 79 * EMB)
    return detail, attn_fwd, attn_bwd, lin


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", type=int, default=64)
    ap.add_argument("--bs", type=int, default=64)
    ap.add_argument("--torch-check", action="store_true")
    a = ap.parse_args()
    d, af, ab, lin = count(a.res, a.bs)
    conv, proj = d["conv"], d["attn_proj"]
    fwd = conv + proj + af + lin
    bwd = 2 * (conv + proj) + ab + 2 * lin
    tot = fwd + bwd
    nparam = 23_227_971 - 4 * 256 + 79 * 256
    print(f"res {a.res}, batch {a.bs}: forward {fwd / 1e9:.1f} GFLOP, backward {bwd / 1e9:.1f} GFLOP, step total {tot / 1e12:.3f} TFLOP "
          f"({tot / a.bs / 1e9:.1f} GFLOP per image)")
    print(f"  convs {conv / 1e9:.1f} G fwd (x3 with backward), attention 1x1 qkv/proj {proj / 1e9:.1f} G fwd, attention kernels {af / 1e9:.2f} G fwd + {ab / 1e9:.2f} G bwd, linears {lin / 1e9:.2f} G fwd")
    print(f"  optimizer + EMA: {nparam / 1e6:.2f}M params, ~{(4 * 4 + 5 * 4) * nparam / 1e9:.1f} GB of memory traffic per step, ~{18 * nparam / 1e9:.2f} GFLOP")
    for tf in (1, 2, 4, 8, 12):
        print(f"  at {tf:>2} TFLOP/s sustained: {tot / (tf * 1e12) * 1e3:7.0f} ms/step, {1500 / (tot / (tf * 1e12)):6.0f} steps in 25 min")
    if a.torch_check:
        import torch
        from torch.utils.flop_counter import FlopCounterMode
        from model import UNet
        m = UNet(78)
        x = torch.randn(2, 3, a.res, a.res); t = torch.rand(2); w = torch.zeros(2, 79); w[:, 78] = 1
        with FlopCounterMode(display=False) as fc:
            m(x, t, w)
        d2, af2, _, lin2 = count(a.res, 2)
        mine = d2["conv"] + d2["attn_proj"] + af2 + lin2
        print(f"torch forward at batch 2: {fc.get_total_flops() / 1e9:.2f} GFLOP; analytic {mine / 1e9:.2f} GFLOP")


if __name__ == "__main__":
    main()
