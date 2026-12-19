"""A 4x upsampler for the 64x64 animal models: 64x64 in, 256x256 out, built only from ops the page's WGSL
runtime already has (3x3 conv with GroupNorm + SiLU on load, nearest 2x upsample, residual add).

    torchrun --nproc_per_node 2 upsample.py --data afhq256.npz --out run/ --time-budget 5400
    python upsample.py --data afhq256.npz --out /tmp/smoke --steps 2 --bs 2 --smoke

Network (layout(), mirrored by web/diffusion.js): conv_in 3->64, six residual blocks at 64x64, nearest 2x,
two blocks at 128x128, nearest 2x, a block 64->32 and one at 32 at 256x256, then GroupNorm + SiLU + conv to
3 channels added to the input upsampled 4x (nearest), so the network learns only the missing detail.
The output conv starts at zero: at step 0 it is a nearest-neighbour upscale.

Data: AFHQv2 photos are 512x512, so every training image has a real 256x256 target; the input is the same
64x64 Lanczos reduction the diffusion models were trained on. Since the upsampler will be fed generated
images, the input gets mild degradation half the time (Gaussian noise, a slight blur).
Loss: L1 + LPIPS (AlexNet) to the target, plus after --gan-start steps a non-saturating GAN term from a
magnitude-preserving discriminator (the same layers as distill.py's head) with R1 and ADA-style augmentation.
Writes log.jsonl, ckpt.pt, up_ema.pt, eval.json (held-out PSNR / LPIPS against nearest and bicubic) and grids.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

sys.path.insert(0, str(Path(__file__).resolve().parent))
from distill import Dist, MPConv, augment, grid_png, mp_lrelu, mp_sum  # noqa: E402

GROUPS = 16
HOLDOUT = 500


def layout():
    """(kind, name, cin, cout). kinds: conv_in, srres (GN+SiLU conv, GN+SiLU conv, residual), up (nearest 2x),
    srout (GN+SiLU conv to 3 channels plus the input upsampled 4x)."""
    ops = [("conv_in", "conv_in", 3, 64)]
    ops += [("srres", f"r{i}", 64, 64) for i in range(6)]
    ops += [("up", "up1", 64, 64), ("srres", "r6", 64, 64), ("srres", "r7", 64, 64), ("up", "up2", 64, 64),
            ("srres", "r8", 64, 32), ("srres", "r9", 32, 32), ("srout", "out", 32, 3)]
    return ops


class SRRes(nn.Module):
    def __init__(self, cin, cout):
        super().__init__()
        self.n1 = nn.GroupNorm(GROUPS, cin)
        self.c1 = nn.Conv2d(cin, cout, 3, padding=1)
        self.n2 = nn.GroupNorm(GROUPS, cout)
        self.c2 = nn.Conv2d(cout, cout, 3, padding=1)
        nn.init.zeros_(self.c2.weight)
        nn.init.zeros_(self.c2.bias)
        self.skip = nn.Conv2d(cin, cout, 1) if cin != cout else None

    def forward(self, x):
        h = self.c1(F.silu(self.n1(x)))
        h = self.c2(F.silu(self.n2(h)))
        return h + (self.skip(x) if self.skip is not None else x)


class Upsampler(nn.Module):
    def __init__(self):
        super().__init__()
        self.ops = layout()
        for kind, name, cin, cout in self.ops:
            if kind == "conv_in":
                self.conv_in = nn.Conv2d(cin, cout, 3, padding=1)
            elif kind == "srres":
                setattr(self, name, SRRes(cin, cout))
            elif kind == "srout":
                self.n_out = nn.GroupNorm(GROUPS, cin)
                self.conv_out = nn.Conv2d(cin, cout, 3, padding=1)
                nn.init.zeros_(self.conv_out.weight)
                nn.init.zeros_(self.conv_out.bias)

    def forward(self, x):
        h = x
        for kind, name, _, _ in self.ops:
            if kind == "conv_in":
                h = self.conv_in(h)
            elif kind == "srres":
                h = getattr(self, name)(h)
            elif kind == "up":
                h = F.interpolate(h, scale_factor=2, mode="nearest")
            elif kind == "srout":
                h = self.conv_out(F.silu(self.n_out(h))) + F.interpolate(x, scale_factor=4, mode="nearest")
        return h


class MPDisc(nn.Module):
    """Unconditional magnitude-preserving discriminator for 256x256: residual MP blocks, average-pool down
    to 4x4, a 4x4 valid conv to a vector, a 1x1 to the logit."""

    def __init__(self, chans=(32, 64, 128, 256, 256, 256, 256)):
        super().__init__()
        self.inp = MPConv(3, chans[0], 1)
        self.blocks = nn.ModuleList()
        self.trans = nn.ModuleList()
        for i in range(len(chans) - 1):            # 256 -> 4 in six halvings
            self.blocks.append(nn.ModuleList([MPConv(chans[i], chans[i], 3), MPConv(chans[i], chans[i], 3)]))
            self.trans.append(MPConv(chans[i], chans[i + 1], 1))
        self.vec = MPConv(chans[-1], chans[-1], 4)
        self.out = MPConv(chans[-1], 1, 1)
        self.gain = nn.Parameter(torch.ones([]))

    def forward(self, x):
        x = self.inp(x.float() * 2)                 # images in [-1, 1] have rms ~0.5
        for (c1, c2), t in zip(self.blocks, self.trans):
            x = mp_sum(x, c2(mp_lrelu(c1(mp_lrelu(x)))))
            x = t(F.avg_pool2d(x, 2) * 2)
        h = mp_lrelu(self.vec(x, padding=0)).flatten(1)
        return self.gain * self.out(h)[:, 0]

    def renorm(self):
        for m in self.modules():
            if isinstance(m, MPConv):
                m.renorm()


def degrade(x, gen):
    """Mild, random: half the batch gets Gaussian noise (sigma up to 0.03) and/or a slight blur."""
    B = x.shape[0]
    dev = x.device
    on = (torch.rand(B, generator=gen) < 0.5).to(dev)
    sig = torch.rand(B, generator=gen).to(dev) * 0.03 * on
    x = x + sig[:, None, None, None] * torch.randn(x.shape, generator=gen).to(dev)
    blur = (torch.rand(B, generator=gen) < 0.25).to(dev)
    k = torch.tensor([0.25, 0.5, 0.25], device=dev)
    k2 = (k[:, None] * k[None]).expand(3, 1, 3, 3)
    xb = F.conv2d(F.pad(x, (1, 1, 1, 1), mode="reflect"), k2, groups=3)
    return torch.where(blur[:, None, None, None], xb, x)


def psnr(a, b):
    mse = ((a.clamp(-1, 1) - b) ** 2).mean(dim=(1, 2, 3))
    return (10 * torch.log10(4 / mse)).mean().item()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="npz with s64 and s256 (uint8 NHWC) and y")
    ap.add_argument("--out", required=True)
    ap.add_argument("--resume", default=None)
    ap.add_argument("--steps", type=int, default=100000)
    ap.add_argument("--time-budget", type=float, default=0)
    ap.add_argument("--bs", type=int, default=16, help="per rank")
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--lr-d", type=float, default=1e-3)
    ap.add_argument("--lpips", type=float, default=1.0)
    ap.add_argument("--gan", type=float, default=0.02)
    ap.add_argument("--gan-start", type=int, default=2000)
    ap.add_argument("--r1", type=float, default=1.0)
    ap.add_argument("--r1-every", type=int, default=4)
    ap.add_argument("--r1-mode", default="exact", choices=["exact", "fd"],
                    help="fd: estimate |grad_x D|^2 as (D(x + s e) - D(x))^2 / s^2 with e ~ N(0, I), in f32; its "
                         "gradient needs only first-order backward, which the browser trainer has")
    ap.add_argument("--r1-sigma", type=float, default=0.02, help="step s of --r1-mode fd")
    ap.add_argument("--seed", type=int, default=17)
    ap.add_argument("--ada-target", type=float, default=0.6)
    ap.add_argument("--ada-kimg", type=float, default=100)
    ap.add_argument("--ema", type=float, default=0.999)
    ap.add_argument("--ckpt", type=int, default=1000)
    ap.add_argument("--log-every", type=int, default=50)
    ap.add_argument("--student", default=None, help="student_ema.pt: upsample its 2-step samples in the grid")
    ap.add_argument("--smoke", action="store_true")
    a = ap.parse_args()

    D = Dist()
    dev = D.dev
    cuda = dev.type == "cuda"
    out = Path(a.out)
    if D.rank == 0:
        out.mkdir(parents=True, exist_ok=True)
    torch.backends.cudnn.benchmark = True
    t_start = time.time()
    z = np.load(a.data)
    X64, X256 = z["s64"], z["s256"]
    perm = np.random.default_rng(0).permutation(len(X64))
    hold, train_idx = perm[:HOLDOUT], perm[HOLDOUT:]
    if a.smoke:
        hold, train_idx = perm[:4], perm[4:]
    L = torch.from_numpy(X64[train_idx]).to(dev)
    Hh = torch.from_numpy(X256[train_idx]).to(dev)
    Lh = torch.from_numpy(X64[hold]).to(dev)
    Hhd = torch.from_numpy(X256[hold]).to(dev)

    G = Upsampler().to(dev)
    Gema = Upsampler().to(dev).eval().requires_grad_(False)
    Gema.load_state_dict(G.state_dict())
    Dn = MPDisc().to(dev)
    import lpips
    # lpips ships its linear-layer weights in torch's legacy format, which torch >= 2.6 refuses under the
    # default weights_only=True; they come with the pip package, so load them with it off
    _load = torch.load
    torch.load = lambda *x, **k: _load(*x, **{**k, "weights_only": False})
    try:
        lp = lpips.LPIPS(net="alex", verbose=False).to(dev).eval().requires_grad_(False)
    finally:
        torch.load = _load
    opt_g = torch.optim.Adam(G.parameters(), lr=a.lr, betas=(0.9, 0.99))
    opt_d = torch.optim.Adam(Dn.parameters(), lr=a.lr_d, betas=(0.0, 0.99))
    sc_g = torch.amp.GradScaler("cuda", enabled=cuda)
    sc_d = torch.amp.GradScaler("cuda", enabled=cuda)
    step, ada_p = 0, 0.0
    if a.resume and Path(a.resume).exists():
        s = torch.load(a.resume, map_location=dev, weights_only=False)
        G.load_state_dict(s["G"]); Gema.load_state_dict(s["Gema"]); Dn.load_state_dict(s["D"])
        opt_g.load_state_dict(s["opt_g"]); opt_d.load_state_dict(s["opt_d"])
        sc_g.load_state_dict(s["sc_g"]); sc_d.load_state_dict(s["sc_d"])
        step, ada_p = s["step"], s["ada_p"]
        if D.rank == 0:
            print(f"resumed at {step}", flush=True)
    gen = torch.Generator().manual_seed(a.seed + 1000 * D.rank + 7919 * step)
    amp = dict(device_type="cuda", dtype=torch.float16, enabled=cuda)
    B = a.bs if not a.smoke else 2

    def to_f(u8):
        return u8.permute(0, 3, 1, 2).float() / 127.5 - 1

    def batch():
        idx = torch.randint(len(L), (B,), generator=gen).to(dev)
        lo, hi = to_f(L[idx]), to_f(Hh[idx])
        f = (torch.rand(B, generator=gen) < 0.5).to(dev)[:, None, None, None]
        return degrade(torch.where(f, lo.flip(3), lo), gen), torch.where(f, hi.flip(3), hi)

    log = open(out / "log.jsonl", "a") if D.rank == 0 else None  # noqa: SIM115 -- held open for the run
    acc, ada_s, tl, stop = {}, torch.zeros(2, device=dev), time.time(), False
    while step < a.steps and not stop:
        lo, hi = batch()
        gan_on = step >= a.gan_start
        # ---- generator
        Dn.requires_grad_(False)
        with torch.autocast(**amp):
            sr = G(lo)
            l1 = (sr.float() - hi).abs().mean()
            lpv = lp(sr.float().clamp(-1, 1), hi).mean() if a.lpips else torch.zeros((), device=dev)
            lg = F.softplus(-Dn(augment(sr.float(), ada_p))).mean() if gan_on else torch.zeros((), device=dev)
        loss = l1 + a.lpips * lpv + (a.gan * lg if gan_on else 0)
        opt_g.zero_grad(set_to_none=True)
        sc_g.scale(loss).backward()
        D.avg_grads(list(G.parameters()))
        sc_g.unscale_(opt_g)
        torch.nn.utils.clip_grad_norm_(G.parameters(), 1.0)
        sc_g.step(opt_g)
        sc_g.update()
        d = min(a.ema, (1 + step) / (10 + step))
        with torch.no_grad():
            torch._foreach_lerp_(list(Gema.parameters()), list(G.parameters()), 1 - d)
        Dn.requires_grad_(True)
        # ---- discriminator (from gan_start - 500, so D is not untrained when G starts listening)
        ld, r1 = torch.zeros((), device=dev), torch.zeros((), device=dev)
        if step >= a.gan_start - 500:
            real = augment(hi, ada_p)
            fake = augment(sr.detach().float(), ada_p)
            do_r1 = a.r1 > 0 and step % a.r1_every == 0
            if do_r1 and a.r1_mode == "exact":
                real = real.detach().requires_grad_(True)
            with torch.autocast(**amp):
                dr, df = Dn(real).float(), Dn(fake).float()
            ld = F.softplus(-dr).mean() + F.softplus(df).mean()
            lossd = ld
            if do_r1 and a.r1_mode == "exact":
                g1, = torch.autograd.grad(sc_d.scale(dr.sum()), real, create_graph=True)
                g1 = g1 / sc_d.get_scale()
                r1 = g1.float().square().sum(dim=(1, 2, 3)).mean()
                lossd = ld + 0.5 * a.r1 * a.r1_every * r1
            elif do_r1:
                # E_e[(D(x + s e) - D(x))^2] / s^2 -> |grad_x D|^2 as s -> 0; both passes in f32, since the
                # difference is ~s |grad D| and f16 would round it away
                e = torch.randn(real.shape, generator=gen).to(dev)
                d0 = Dn(real.float()).float()
                d1 = Dn(real.float() + a.r1_sigma * e).float()
                r1 = ((d1 - d0) / a.r1_sigma).square().mean()
                lossd = ld + 0.5 * a.r1 * a.r1_every * r1
                if step % (a.r1_every * 25) == 0 and D.rank == 0:   # monitor: the exact norm, no graph
                    xr = real.detach().float().requires_grad_(True)
                    gx, = torch.autograd.grad(Dn(xr).float().sum(), xr)
                    acc.setdefault("r1_exact", []).append(float(gx.square().sum(dim=(1, 2, 3)).mean()))
            opt_d.zero_grad(set_to_none=True)
            sc_d.scale(lossd).backward()
            D.avg_grads(list(Dn.parameters()))
            sc_d.unscale_(opt_d)
            torch.nn.utils.clip_grad_norm_(Dn.parameters(), 1.0)
            sc_d.step(opt_d)
            sc_d.update()
            Dn.renorm()
            ada_s += torch.stack([dr.detach().sign().sum(), torch.tensor(float(B), device=dev)])
            if step % 4 == 0:
                s = D.sum(ada_s.clone())
                rt = float(s[0] / s[1])
                ada_p = float(min(0.8, max(0.0, ada_p + math.copysign(1, rt - a.ada_target)
                                           * B * D.world * 4 / (a.ada_kimg * 1000))))
                acc.setdefault("ada_rt", []).append(rt)
                ada_s.zero_()
        step += 1
        for k, v in (("l1", l1), ("lpips", lpv), ("gan_g", lg), ("gan_d", ld), ("r1", r1)):
            acc.setdefault(k, []).append(float(v.detach()))
        if D.rank == 0 and (step % a.log_every == 0 or a.smoke):
            rec = {"step": step, **{k: float(np.mean(v)) for k, v in acc.items()}, "ada_p": ada_p,
                   "s_per_step": (time.time() - tl) / (1 if a.smoke else a.log_every), "t": time.time() - t_start}
            log.write(json.dumps(rec) + "\n"); log.flush()
            print(json.dumps({k: round(v, 5) if isinstance(v, float) else v for k, v in rec.items()}), flush=True)
            acc, tl = {}, time.time()
        if a.time_budget and time.time() - t_start > a.time_budget:
            stop = True
        if D.world > 1:
            stop = bool(D.sum(torch.tensor([1.0 if stop else 0.0], device=dev)).item() > 0)
        if step % a.ckpt == 0 or stop or step >= a.steps:
            if D.rank == 0:
                s = {"G": G.state_dict(), "Gema": Gema.state_dict(), "D": Dn.state_dict(), "opt_g": opt_g.state_dict(),
                     "opt_d": opt_d.state_dict(), "sc_g": sc_g.state_dict(), "sc_d": sc_d.state_dict(),
                     "step": step, "ada_p": ada_p}
                torch.save(s, out / "ckpt.pt.tmp"); os.replace(out / "ckpt.pt.tmp", out / "ckpt.pt")
                torch.save(Gema.state_dict(), out / "up_ema.pt.tmp"); os.replace(out / "up_ema.pt.tmp", out / "up_ema.pt")
                print(f"ckpt {step}", flush=True)
            D.barrier()
    if D.rank == 0:
        evaluate(Gema, lp, Lh, Hhd, out, dev, step, a.student)
        (out / "DONE").write_text(str(step))
        print(f"DONE step {step} in {time.time() - t_start:.0f}s", flush=True)


@torch.no_grad()
def evaluate(Gm, lp, Lh, Hhd, out, dev, step, student=None):
    """Held-out images: PSNR and LPIPS of the upsampler against nearest and bicubic 4x."""
    res = {"step": step, "n": len(Lh)}
    for name, fn in (("nearest", lambda x: F.interpolate(x, scale_factor=4, mode="nearest")),
                     ("bicubic", lambda x: F.interpolate(x, scale_factor=4, mode="bicubic", align_corners=False)),
                     ("upsampler", Gm)):
        ps, lps = [], []
        for i in range(0, len(Lh), 50):
            lo = Lh[i:i + 50].permute(0, 3, 1, 2).float() / 127.5 - 1
            hi = Hhd[i:i + 50].permute(0, 3, 1, 2).float() / 127.5 - 1
            sr = fn(lo).float().clamp(-1, 1)
            ps.append(psnr(sr, hi)); lps.append(lp(sr, hi).mean().item())
        res[name] = {"psnr": float(np.mean(ps)), "lpips": float(np.mean(lps))}
    (out / "eval.json").write_text(json.dumps(res, indent=1))
    print("eval", json.dumps(res), flush=True)
    lo = Lh[:8].permute(0, 3, 1, 2).float() / 127.5 - 1
    hi = Hhd[:8].permute(0, 3, 1, 2).float() / 127.5 - 1
    rows = [F.interpolate(lo, scale_factor=4, mode="bicubic", align_corners=False), Gm(lo), hi]
    grid_png(torch.cat(rows).clamp(-1, 1), out / f"holdout_{step:06d}.png", nrow=8)   # bicubic / upsampler / truth
    if student and Path(student).exists():
        from model import UNet, sample
        sd = torch.load(student, map_location=dev, weights_only=False)
        m = UNet(sd["cls.weight"].shape[0] - 1).to(dev).eval()
        m.load_state_dict(sd)
        ys = torch.arange(3).repeat_interleave(4)
        x = sample(m, ys, steps=2, cfg=1.0, seed=3, device=dev).float()
        rows = [F.interpolate(x, scale_factor=4, mode="bicubic", align_corners=False), Gm(x)]
        grid_png(torch.cat(rows).clamp(-1, 1), out / f"student_{step:06d}.png", nrow=12)


if __name__ == "__main__":
    main()
