"""Distil the 24-step teacher into a 1-4 step student: DMD2 with a magnitude-preserving GAN head.

    torchrun --nproc_per_node 2 distill.py --teacher web/model --data afhq64.npz --out run/ --time-budget 3600
    python distill.py --teacher web/model --data afhq64.npz --out /tmp/smoke --steps 2 --bs 2 --smoke

Three networks, all the teacher's U-Net (train/model.py):
  - real score: the teacher, frozen, run with classifier-free guidance --cfg.
  - student G: starts as the teacher. It takes x_t at t in {1, .75, .5, .25} and returns v, so the page's
    Euler sampler with steps=1, 2 or 4 and guidance 1 runs it unchanged: x0 = x_t - t v, and the Euler step
    to t' is x0 + t' (x_t - x0) / t, which re-noises with the predicted noise. Inputs for later steps come
    from running G on its own chain (DMD2 "backward simulation"), deterministic like the page.
  - fake score F: starts as the teacher, trained with the teacher's rectified-flow loss on G's samples, so
    it tracks the student's distribution. Its encoder output (after the middle block, 256 x 8 x 8) also
    feeds a GAN head D built from magnitude-preserving layers (arXiv 2612.25388: centred l2-normalised
    weights renormalised after every update, MP leaky ReLU, MP residual sums).
G's loss is the DMD gradient (fake x0 minus real x0 at a random noise level, normalised per sample) plus a
non-saturating GAN term. F+D's loss is the denoising loss plus the GAN loss on real images, with R1 on the
head's input. D sees every image through ADA-style augmentation whose probability adapts to keep
E[sign D(real)] near --ada-target, since AFHQ is only 15,803 images.

Multi-GPU without DDP wrappers: each rank runs its own batch and gradients are averaged with one
all_reduce per optimizer step (the three networks share modules across passes, which DDP handles badly).
Writes log.jsonl, ckpt.pt (everything, for --resume), student_ema.pt and grids of 1/2/4-step samples.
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
from model import UNet, sample  # noqa: E402

STUDENT_T = {1: [1.0], 2: [1.0, 0.5], 4: [1.0, 0.75, 0.5, 0.25]}


# ---------------------------------------------------------------- magnitude-preserving GAN head

def normalize(x, dim=None, eps=1e-4):
    """EDM2: scale x so its rms over `dim` (default: all but dim 0) is 1."""
    if dim is None:
        dim = list(range(1, x.ndim))
    n = torch.linalg.vector_norm(x, dim=dim, keepdim=True, dtype=torch.float32)
    n = torch.add(eps, n, alpha=math.sqrt(n.numel() / x.numel()))
    return x / n.to(x.dtype)


def center_normalize(w):
    """Centred l2 weight normalisation: each output filter has zero mean and unit rms."""
    w = w - w.mean(dim=list(range(1, w.ndim)), keepdim=True)
    return normalize(w)


def mp_lrelu(x, a=0.2):
    return F.leaky_relu(x, a) * math.sqrt(2 / (1 + a * a))


def mp_sum(a, b, t=0.3):
    return a.lerp(b, t) / math.sqrt((1 - t) ** 2 + t ** 2)


class MPConv(nn.Module):
    def __init__(self, cin, cout, k):
        super().__init__()
        self.k = k
        self.weight = nn.Parameter(center_normalize(torch.randn(cout, cin, k, k)))

    def forward(self, x, padding=None):
        w = center_normalize(self.weight.float()) / math.sqrt(self.weight[0].numel())
        w = w.to(x.dtype)
        if self.k == 1 and x.ndim == 2:
            return x @ w[:, :, 0, 0].t()
        return F.conv2d(x, w, padding=self.k // 2 if padding is None else padding)

    @torch.no_grad()
    def renorm(self):
        """Forced post-update normalisation: the stored weight itself stays centred and unit-rms."""
        self.weight.copy_(center_normalize(self.weight.float()))


class MPHead(nn.Module):
    """Projection discriminator on F's 8x8 bottleneck. Input is pixel-normalised so the head never sees the
    encoder's raw magnitude; every layer keeps unit second moment, so D cannot win by inflating logits."""

    def __init__(self, cin=256, c=256, nclass=3, blocks=2):
        super().__init__()
        self.inp = MPConv(cin, c, 1)
        self.blocks = nn.ModuleList([nn.ModuleList([MPConv(c, c, 3), MPConv(c, c, 3)]) for _ in range(blocks)])
        self.down = MPConv(c, c, 3)
        self.vec = MPConv(c, c, 4)          # 4x4 valid conv: 4x4 map -> one c-vector
        self.emb = nn.Parameter(center_normalize(torch.randn(nclass, c, 1, 1)))
        self.uncond = MPConv(c, 1, 1)
        self.gain = nn.Parameter(torch.ones([]))

    def forward(self, f, y):
        x = self.inp(normalize(f.float(), dim=1))
        for c1, c2 in self.blocks:
            x = mp_sum(x, c2(mp_lrelu(c1(mp_lrelu(x)))))
        x = mp_lrelu(self.down(x))
        x = F.avg_pool2d(x, 2) * 2                       # 8 -> 4; x2 restores the rms of averaged noise-like maps
        h = mp_lrelu(self.vec(x, padding=0)).flatten(1)   # B x c
        e = center_normalize(self.emb.float())[y, :, 0, 0]
        proj = (h * e).sum(1) / math.sqrt(h.shape[1])
        return self.gain * (proj + self.uncond(h)[:, 0]) / math.sqrt(2)

    def renorm(self):
        for m in self.modules():
            if isinstance(m, MPConv):
                m.renorm()
        with torch.no_grad():
            self.emb.copy_(center_normalize(self.emb.float()))


# ---------------------------------------------------------------- ADA-style differentiable augmentation

def augment(x, p):
    """Per-sample, each with probability p: integer translation up to 1/8 of the side, brightness, contrast,
    saturation (ADA's 'bgc' minus the orientation-leaking ops). Differentiable in x."""
    if p <= 0:
        return x
    B, C, H, W = x.shape
    dev = x.device

    def on():
        return (torch.rand(B, device=dev) < p).float()

    # translation (with reflection padding), via grid_sample on an integer-pixel shift
    tx = torch.round((torch.rand(B, device=dev) * 2 - 1) * W / 8) * on()
    ty = torch.round((torch.rand(B, device=dev) * 2 - 1) * H / 8) * on()
    if bool((tx != 0).any() or (ty != 0).any()):
        theta = torch.zeros(B, 2, 3, device=dev)
        theta[:, 0, 0] = 1
        theta[:, 1, 1] = 1
        theta[:, 0, 2] = tx * 2 / W
        theta[:, 1, 2] = ty * 2 / H
        grid = F.affine_grid(theta, (B, C, H, W), align_corners=False)
        x = F.grid_sample(x.float(), grid, mode="nearest", padding_mode="reflection", align_corners=False).to(x.dtype)
    b = torch.randn(B, device=dev) * 0.2 * on()
    x = x + b[:, None, None, None]
    c = torch.exp2(torch.randn(B, device=dev) * 0.5 * on())
    mu = x.mean(dim=(1, 2, 3), keepdim=True)
    x = (x - mu) * c[:, None, None, None] + mu
    s = torch.exp2(torch.randn(B, device=dev) * 1.0 * on())
    luma = x.mean(dim=1, keepdim=True)
    x = (x - luma) * s[:, None, None, None] + luma
    return x


# ---------------------------------------------------------------- helpers

def encode(m, x, t, y):
    """The U-Net's forward up to and including the middle block: the 256 x 8 x 8 bottleneck."""
    e = m.embed(t, y)
    h = x
    for kind, name, _, _ in m.ops:
        if kind == "conv_in":
            h = m.conv_in(h)
        elif kind == "res":
            h = getattr(m, name)(h, e)
        elif kind in ("attn", "down"):
            h = getattr(m, name)(h)
        if name == "m2":
            return h
    raise RuntimeError("no m2 block")


def load_teacher(teacher_dir: Path):
    """The teacher exactly as the page has it: f16 weights.bin, cast to f32."""
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from export import load_bin
    return load_bin(teacher_dir / "weights.bin", teacher_dir / "manifest.json")


def load_data(path: Path):
    z = np.load(path)
    return z["s64"], z["y"]


class Dist:
    def __init__(self):
        self.world = int(os.environ.get("WORLD_SIZE", "1"))
        self.rank = int(os.environ.get("RANK", "0"))
        self.local = int(os.environ.get("LOCAL_RANK", "0"))
        if self.world > 1:
            import torch.distributed as dist
            dist.init_process_group("nccl")
            self.d = dist
        if torch.cuda.is_available():
            torch.cuda.set_device(self.local)
            self.dev = torch.device("cuda", self.local)
        else:
            self.dev = torch.device("cpu")

    def avg_grads(self, params):
        if self.world == 1:
            return
        gs = [p.grad for p in params if p.grad is not None]
        flat = torch.cat([g.reshape(-1).float() for g in gs])
        self.d.all_reduce(flat)
        flat /= self.world
        o = 0
        for g in gs:
            n = g.numel()
            g.copy_(flat[o:o + n].view_as(g))
            o += n

    def sum(self, v: torch.Tensor):
        if self.world > 1:
            self.d.all_reduce(v)
        return v

    def barrier(self):
        if self.world > 1:
            self.d.barrier()


def grid_png(x, path, nrow):
    from PIL import Image
    x = ((x.clamp(-1, 1) + 1) * 127.5).round().byte().permute(0, 2, 3, 1).cpu().numpy()
    n, h, w, _ = x.shape
    rows = math.ceil(n / nrow)
    g = np.zeros((rows * (h + 2), nrow * (w + 2), 3), np.uint8)
    for i in range(n):
        r, c = divmod(i, nrow)
        g[r * (h + 2):r * (h + 2) + h, c * (w + 2):c * (w + 2) + w] = x[i]
    Image.fromarray(g).save(path)


# ---------------------------------------------------------------- training

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--teacher", required=True, help="dir with weights.bin + manifest.json")
    ap.add_argument("--data", required=True, help="npz with s64 (N x 64 x 64 x 3 uint8) and y")
    ap.add_argument("--out", required=True)
    ap.add_argument("--resume", default=None, help="ckpt.pt to continue from")
    ap.add_argument("--steps", type=int, default=100000, help="stop after this many generator steps in total")
    ap.add_argument("--time-budget", type=float, default=0, help="seconds; checkpoint and stop when spent")
    ap.add_argument("--bs", type=int, default=32, help="per-rank batch")
    ap.add_argument("--cfg", type=float, default=1.5, help="guidance of the real score")
    ap.add_argument("--lr-g", type=float, default=1e-5)
    ap.add_argument("--lr-f", type=float, default=1e-5)
    ap.add_argument("--lr-d", type=float, default=1e-3, help="MP head")
    ap.add_argument("--ratio", type=int, default=2, help="fake/D updates per generator update")
    ap.add_argument("--gan-g", type=float, default=3e-3, help="weight of the GAN term in G's loss")
    ap.add_argument("--gan-d", type=float, default=1e-2, help="weight of the GAN term in F+D's loss")
    ap.add_argument("--r1", type=float, default=1.0, help="R1 gamma on the head's (pixel-normalised) input")
    ap.add_argument("--kprob", default="0.4,0.3,0.3", help="probability of training on the 1/2/4-step chain")
    ap.add_argument("--gan-tmax", type=float, default=0.6, help="noise level for D inputs ~ U(0.02, gan_tmax)")
    ap.add_argument("--ada-target", type=float, default=0.6)
    ap.add_argument("--ada-kimg", type=float, default=100, help="thousand images for p to move by 1")
    ap.add_argument("--ada-max", type=float, default=0.8)
    ap.add_argument("--ema", type=float, default=0.999)
    ap.add_argument("--ckpt", type=int, default=500, help="generator steps between checkpoints")
    ap.add_argument("--log-every", type=int, default=20)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--smoke", action="store_true")
    a = ap.parse_args()

    D = Dist()
    dev = D.dev
    cuda = dev.type == "cuda"
    out = Path(a.out)
    if D.rank == 0:
        out.mkdir(parents=True, exist_ok=True)
    torch.backends.cudnn.benchmark = True
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True
    t_start = time.time()

    X, Y = load_data(Path(a.data))
    if a.smoke:
        X, Y = X[:64], Y[:64]
    X = torch.from_numpy(X).to(dev)
    Y = torch.from_numpy(Y).to(dev)

    teacher = load_teacher(Path(a.teacher)).to(dev).eval().requires_grad_(False)
    nclass = teacher.nclass
    G = UNet(nclass).to(dev)
    G.load_state_dict(teacher.state_dict())
    Fk = UNet(nclass).to(dev)
    Fk.load_state_dict(teacher.state_dict())
    Gema = UNet(nclass).to(dev).eval().requires_grad_(False)
    Gema.load_state_dict(teacher.state_dict())
    head = MPHead(256, 256, nclass).to(dev)
    for m in (teacher, G, Fk, Gema):
        m.to(memory_format=torch.channels_last)

    opt_g = torch.optim.Adam(G.parameters(), lr=a.lr_g, betas=(0.0, 0.99))
    opt_f = torch.optim.Adam([{"params": Fk.parameters(), "lr": a.lr_f},
                              {"params": head.parameters(), "lr": a.lr_d}], betas=(0.0, 0.99))
    sc_g = torch.amp.GradScaler("cuda", enabled=cuda)
    sc_f = torch.amp.GradScaler("cuda", enabled=cuda)
    step, ada_p, images = 0, 0.0, 0
    if a.resume and Path(a.resume).exists():
        s = torch.load(a.resume, map_location=dev, weights_only=False)
        G.load_state_dict(s["G"]); Fk.load_state_dict(s["F"]); Gema.load_state_dict(s["Gema"])
        head.load_state_dict(s["head"]); opt_g.load_state_dict(s["opt_g"]); opt_f.load_state_dict(s["opt_f"])
        sc_g.load_state_dict(s["sc_g"]); sc_f.load_state_dict(s["sc_f"])
        step, ada_p, images = s["step"], s["ada_p"], s.get("images", 0)
        if D.rank == 0:
            print(f"resumed at step {step}, ada_p {ada_p:.3f}", flush=True)
    gen = torch.Generator(device="cpu").manual_seed(a.seed * 1000 + D.rank + 7919 * step)
    kprob = torch.tensor([float(v) for v in a.kprob.split(",")])
    ks = [1, 2, 4]
    B = a.bs
    amp = dict(device_type="cuda", dtype=torch.float16, enabled=cuda)
    null = torch.full((B,), nclass, device=dev, dtype=torch.long)

    def real_batch():
        idx = torch.randint(X.shape[0], (B,), generator=gen).to(dev)
        x = X[idx].permute(0, 3, 1, 2).float() / 127.5 - 1
        f = (torch.rand(B, generator=gen) < 0.5).to(dev)
        return torch.where(f[:, None, None, None], x.flip(3), x), Y[idx]

    def student_x0(train: bool):
        """One backward-simulation draw: G's x0 prediction at a random step of a random 1/2/4-step chain."""
        k = ks[int(torch.multinomial(kprob, 1, generator=gen))]
        i = int(torch.randint(k, (1,), generator=gen))
        ts = STUDENT_T[k] + [0.0]
        y = torch.randint(nclass, (B,), generator=gen).to(dev)
        x = torch.randn(B, 3, 64, 64, generator=gen).to(dev)
        with torch.no_grad(), torch.autocast(**amp):
            for j in range(i):
                v = G(x, torch.full((B,), ts[j], device=dev), y).float()
                x = x + (ts[j + 1] - ts[j]) * v
        with torch.set_grad_enabled(train), torch.autocast(**amp):
            v = G(x, torch.full((B,), ts[i], device=dev), y).float()
        return x - ts[i] * v, y, k, i

    def noise(x0, lo, hi):
        t = lo + (hi - lo) * torch.rand(B, device=dev)
        eps = torch.randn_like(x0)
        return (1 - t)[:, None, None, None] * x0 + t[:, None, None, None] * eps, t

    log = open(out / "log.jsonl", "a") if D.rank == 0 else None  # noqa: SIM115 -- held open for the run
    acc = {}
    ada_sign, ada_n = torch.zeros(2, device=dev), 0
    tl = time.time()
    stop = False
    while step < a.steps and not stop:
        # ---------------- generator step
        Fk.requires_grad_(False)
        head.requires_grad_(False)
        x0, y, k, i = student_x0(True)
        with torch.no_grad():
            xt, t = noise(x0.detach(), 0.02, 0.98)
            with torch.autocast(**amp):
                vr2 = teacher(torch.cat([xt, xt]), torch.cat([t, t]), torch.cat([y, null])).float()
                vf = Fk(xt, t, y).float()
            vc, vu = vr2.chunk(2)
            vr = vu + a.cfg * (vc - vu)
            x0_real = xt - t[:, None, None, None] * vr
            x0_fake = xt - t[:, None, None, None] * vf
            w = (x0.detach() - x0_real).abs().mean(dim=(1, 2, 3), keepdim=True).clamp_min(1e-4)
            grad = (x0_fake - x0_real) / w
            grad = torch.nan_to_num(grad)
        loss_dmd = 0.5 * F.mse_loss(x0, (x0 - grad).detach())
        xg, tg = noise(augment(x0, ada_p), 0.02, a.gan_tmax)
        with torch.autocast(**amp):
            logit_g = head(encode(Fk, xg, tg, y), y).float()
        loss_gg = F.softplus(-logit_g).mean()
        loss_g = loss_dmd + a.gan_g * loss_gg
        opt_g.zero_grad(set_to_none=True)
        sc_g.scale(loss_g).backward()
        D.avg_grads(list(G.parameters()))
        sc_g.unscale_(opt_g)
        gn_g = torch.nn.utils.clip_grad_norm_(G.parameters(), 1.0)
        sc_g.step(opt_g)
        sc_g.update()
        d = min(a.ema, (1 + step) / (10 + step))
        with torch.no_grad():
            torch._foreach_lerp_(list(Gema.parameters()), list(G.parameters()), 1 - d)
        step += 1
        images += B * D.world
        Fk.requires_grad_(True)
        head.requires_grad_(True)

        # ---------------- fake score + D steps
        for r in range(a.ratio):
            if r == 0:
                xf, yf = x0.detach(), y
            else:
                with torch.no_grad():
                    xf, yf, _, _ = student_x0(False)
                xf = xf.detach()
            # denoising loss on the student's samples (the teacher's own objective)
            tf = torch.sigmoid(torch.randn(B, device=dev))
            eps = torch.randn_like(xf)
            xtf = (1 - tf)[:, None, None, None] * xf + tf[:, None, None, None] * eps
            xr, yr = real_batch()
            xdr, tdr = noise(augment(xr, ada_p), 0.02, a.gan_tmax)
            xdf, tdf = noise(augment(xf, ada_p), 0.02, a.gan_tmax)
            with torch.autocast(**amp):
                v = Fk(xtf, tf, yf).float()
                fr = encode(Fk, xdr, tdr, yr)
                ff = encode(Fk, xdf, tdf, yf)
                lr_ = head(fr, yr).float()
                lf_ = head(ff, yf).float()
            loss_den = F.mse_loss(v, eps - xf)
            loss_d = F.softplus(-lr_).mean() + F.softplus(lf_).mean()
            loss_r1 = torch.zeros((), device=dev)
            if a.r1 > 0:
                fr_d = fr.detach().float().requires_grad_(True)
                g1, = torch.autograd.grad(head(fr_d, yr).sum(), fr_d, create_graph=True)
                loss_r1 = g1.square().sum(dim=(1, 2, 3)).mean()
            loss_f = loss_den + a.gan_d * (loss_d + 0.5 * a.r1 * loss_r1)
            opt_f.zero_grad(set_to_none=True)
            sc_f.scale(loss_f).backward()
            D.avg_grads(list(Fk.parameters()) + list(head.parameters()))
            sc_f.unscale_(opt_f)
            gn_f = torch.nn.utils.clip_grad_norm_(list(Fk.parameters()) + list(head.parameters()), 1.0)
            sc_f.step(opt_f)
            sc_f.update()
            head.renorm()
            with torch.no_grad():
                ada_sign += torch.stack([lr_.sign().sum(), torch.tensor(float(B), device=dev)])
            ada_n += 1

        # ---------------- ADA
        if ada_n >= 4:
            s = D.sum(ada_sign.clone())
            rt = float(s[0] / s[1])
            adj = math.copysign(1, rt - a.ada_target) * (B * D.world * ada_n) / (a.ada_kimg * 1000)
            ada_p = float(min(a.ada_max, max(0.0, ada_p + adj)))
            acc["ada_rt"] = rt
            ada_sign.zero_()
            ada_n = 0

        for kname, val in (("dmd", loss_dmd), ("gan_g", loss_gg), ("den", loss_den), ("gan_d", loss_d),
                           ("r1", loss_r1), ("gn_g", gn_g), ("gn_f", gn_f),
                           ("d_real", lr_.mean()), ("d_fake", lf_.mean())):
            acc.setdefault(kname, []).append(float(val.detach()) if torch.is_tensor(val) else float(val))
        if D.rank == 0 and (step % a.log_every == 0 or a.smoke):
            rec = {"step": step, "images": images, **{kk: float(np.mean(vv)) for kk, vv in acc.items()
                                                       if isinstance(vv, list)},
                   "ada_p": ada_p, "ada_rt": acc.get("ada_rt"), "scale_g": sc_g.get_scale(),
                   "s_per_step": (time.time() - tl) / (1 if a.smoke else a.log_every), "t": time.time() - t_start}
            log.write(json.dumps(rec) + "\n"); log.flush()
            print(json.dumps({kk: (round(vv, 5) if isinstance(vv, float) else vv) for kk, vv in rec.items()}),
                  flush=True)
            acc = {}
            tl = time.time()
        if a.time_budget and time.time() - t_start > a.time_budget:
            stop = True
        # every rank must agree on stopping
        if D.world > 1:
            flag = D.sum(torch.tensor([1.0 if stop else 0.0], device=dev))
            stop = bool(flag.item() > 0)
        if step % a.ckpt == 0 or stop or step >= a.steps:
            if D.rank == 0:
                save(out, G, Fk, Gema, head, opt_g, opt_f, sc_g, sc_f, step, ada_p, images, nclass, dev)
            D.barrier()
    if D.rank == 0:
        (out / "DONE").write_text(str(step))
        print(f"DONE step {step} in {time.time() - t_start:.0f}s", flush=True)


def save(out, G, Fk, Gema, head, opt_g, opt_f, sc_g, sc_f, step, ada_p, images, nclass, dev):
    s = {"G": G.state_dict(), "F": Fk.state_dict(), "Gema": Gema.state_dict(), "head": head.state_dict(),
         "opt_g": opt_g.state_dict(), "opt_f": opt_f.state_dict(), "sc_g": sc_g.state_dict(),
         "sc_f": sc_f.state_dict(), "step": step, "ada_p": ada_p, "images": images}
    torch.save(s, out / "ckpt.pt.tmp")
    os.replace(out / "ckpt.pt.tmp", out / "ckpt.pt")
    torch.save(Gema.state_dict(), out / "student_ema.pt.tmp")
    os.replace(out / "student_ema.pt.tmp", out / "student_ema.pt")
    ys = torch.arange(nclass).repeat_interleave(8)
    rows = []
    for k in (1, 2, 4):
        rows.append(sample(Gema, ys, steps=k, cfg=1.0, seed=0, device=dev).float())
    grid_png(torch.cat(rows), out / f"samples_{step:06d}.png", nrow=8)
    print(f"ckpt {step}", flush=True)


if __name__ == "__main__":
    main()
