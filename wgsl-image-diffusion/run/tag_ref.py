"""Torch replay of the browser tag-model trainer (web/train/tag_train.js), step for step, and its fixtures.

  python3 -I run/tag_ref.py schedule --steps 6000 --bs 64 --out DIR [--seed 0] [--n 15803]
  python3 -I run/tag_ref.py fixture --res 32 --steps 10 --bs 4 [--micro 2] [--warmup 2] [--n 64]   -> fixtures/tag32/

train/tagtrain.py is the reference semantics (UNet with the T tag rows plus a null row, conditioning = float weights over the
rows; each tag slot kept with prob keep, all dropped with prob 0.1 or when nothing is kept; flip; t = sigmoid(N(0,1));
x_t = (1-t) x0 + t eps; loss mse(v, eps - x0); AdamW lr 1e-4 (cls.weight: lr_emb) betas (0.9, 0.99) wd 0 with linear warmup, global grad-norm clip 1,
EMA min(0.999, (1+s)/(10+s))). tagtrain.py draws its randomness from one torch generator; here every per-step random quantity is a
function of (seed, step, image-in-batch) so the browser can reproduce it:
  schedule files (numpy default_rng(2000 + seed)): idx u32 [steps,bs], flip u8 [steps,bs], kept u8 [steps,bs,S] (slot kept?),
      drop u8 [steps,bs] (all tags dropped?); S = number of slots (8). Weights: the photo's tags in kept slots; the null row when
      drop or nothing is left.
  eps: the kit's noise kernel (convnorm.js) with X = 0, sigma = 1: PCG hash of (seed, step, n) + Box-Muller, element i of image n.
  t:   sigmoid of the same generator's value at element index CHW (past the image's last element), float64, rounded to f32.
  temb: the sinusoidal embedding of the f32 t in float64, rounded to f32.
The torch side computes eps in float64 where the GPU kernel works in f32 (~1e-7 relative).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE / "train"))
from model import UNet  # noqa: E402

R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev"
UA = "wid-tag-ref/1.0"
TEACHER = R2 + "/models/wgsl-image-diffusion/model/weights.bin"
DATA = R2 + "/data/wgsl-image-diffusion/afhq64-v1"
U32 = np.uint32
TDIM = 128
SLOTS = 8


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=900) as r:
        return r.read()


# ---------------------------------------------------------------- the kit's PCG noise, float64
def pcg(v):
    v = np.asarray(v, dtype=U32)
    with np.errstate(over="ignore"):
        s = v * U32(747796405) + U32(2891336453)
        w = ((s >> ((s >> U32(28)) + U32(4))) ^ s) * U32(277803737)
        return (w >> U32(22)) ^ w


def noise_g(seed, step, n, idx):
    """g for element indices idx of image n (float64): convnorm.js noiseG."""
    k = pcg(U32(seed) ^ pcg(U32(step) ^ pcg(U32(n))))
    i = np.asarray(idx, dtype=U32)
    h1 = pcg(k ^ (U32(2) * i))
    h2 = pcg(k ^ (U32(2) * i + U32(1)))
    u1 = ((h1 >> U32(8)).astype(np.float64) + 1) * 2.0 ** -24
    u2 = (h2 >> U32(8)).astype(np.float64) * 2.0 ** -24
    return np.sqrt(-2 * np.log(u1)) * np.cos(2 * np.pi * u2)


def temb_np(t32):
    half = TDIM // 2
    freqs = np.exp(-math.log(10000.0) * np.arange(half, dtype=np.float64) / half)
    a = (t32.astype(np.float64) * 1000.0)[:, None] * freqs[None]
    return np.concatenate([np.cos(a), np.sin(a)], 1).astype(np.float32)


# ---------------------------------------------------------------- schedule
def make_schedule(seed, steps, bs, n, keep=0.5, drop=0.1):
    r = np.random.default_rng(2000 + seed)
    idx = r.integers(0, n, size=(steps, bs)).astype(np.uint32)
    flip = (r.random((steps, bs)) < 0.5).astype(np.uint8)
    kept = (r.random((steps, bs, SLOTS)) < keep).astype(np.uint8)
    dropped = (r.random((steps, bs)) < drop).astype(np.uint8)
    return idx, flip, kept, dropped


def write_schedule(out, seed, steps, bs, n, keep=0.5, drop=0.1):
    out.mkdir(parents=True, exist_ok=True)
    idx, flip, kept, dropped = make_schedule(seed, steps, bs, n, keep, drop)
    for nm, v in (("idx", idx), ("flip", flip), ("kept", kept), ("drop", dropped)):
        v.tofile(out / f"{nm}.bin")
    (out / "schedule.json").write_text(json.dumps({"seed": seed, "steps": steps, "bs": bs, "n": n, "keep": keep, "drop": drop, "slots": SLOTS,
        "files": {"idx": "u32[steps,bs]", "flip": "u8[steps,bs]", "kept": "u8[steps,bs,8]", "drop": "u8[steps,bs]"}}, indent=1))
    return idx, flip, kept, dropped


def cond_weights(M, slot_of, idx, kept, dropped):
    """[bs, T+1] float32: kept tags of the photo, or the null row."""
    w = M[idx].astype(np.float32) * kept[:, slot_of].astype(np.float32)
    none = (dropped != 0) | (w.sum(1) == 0)
    w = w * (~none)[:, None]
    return np.concatenate([w, none[:, None].astype(np.float32)], 1)


# ---------------------------------------------------------------- model
class UNetT(UNet):
    """The UNet taking the sinusoidal t embedding and float weights over the class rows."""

    def embed(self, temb, w):
        return F.silu(self.t2(F.silu(self.t1(temb))) + w @ self.cls.weight)


def teacher_init(weights_bin, manifest, names, slots):
    """Teacher-derived state dict for the T-tag model: every layer copied, species rows from cat/dog/wild, null row from the null row."""
    w = np.fromfile(weights_bin, np.float16).astype(np.float32)
    man = json.loads(Path(manifest).read_text())["tensors"]
    sd = {k: torch.from_numpy(w[o:o + int(np.prod(s))].reshape(s).copy()) for k, (o, s) in man.items()}
    old = sd["cls.weight"]                                   # cat, dog, wild, null
    T = len(names)
    new = torch.zeros(T + 1, old.shape[1])
    for j, (s, nm) in enumerate(zip(slots, names)):
        if s == "species":
            new[j] = old[0] if nm == "cat" else old[1] if nm == "dog" else old[2]
    new[T] = old[3]
    sd["cls.weight"] = new
    return sd


def replay(sd, T, cfg, sched, M, slot_of, shard_u8, log=print):
    """Run cfg['steps'] steps in float32 on CPU. shard_u8: [n, res, res, 3] uint8. Returns losses, final params and EMA (torch state dicts)."""
    res, bs, steps = cfg["res"], cfg["bs"], cfg["steps"]
    idx, flip, kept, dropped = sched
    model = UNetT(T)
    model.load_state_dict(sd)
    ema = UNetT(T).requires_grad_(False)
    ema.load_state_dict(sd)
    # two groups: cls.weight (the class-embedding rows) at lr_emb, everything else at lr
    others = [p for n, p in model.named_parameters() if n != "cls.weight"]
    opt = torch.optim.AdamW([{"params": others, "lr": cfg["lr"]}, {"params": [model.cls.weight], "lr": cfg["lr_emb"]}],
                            betas=(0.9, 0.99), eps=1e-8, weight_decay=0.0)
    chw = 3 * res * res
    losses, gns = [], []
    for s in range(steps):
        x0 = torch.from_numpy(shard_u8[idx[s]]).permute(0, 3, 1, 2).float() / 127.5 - 1
        fl = torch.from_numpy(flip[s].astype(bool))[:, None, None, None]
        x0 = torch.where(fl, x0.flip(3), x0)
        eps = torch.from_numpy(np.stack([noise_g(cfg["seed"], s, n, np.arange(chw)).reshape(3, res, res) for n in range(bs)]).astype(np.float32))
        t32 = np.array([1 / (1 + math.exp(-float(noise_g(cfg["seed"], s, n, [chw])[0]))) for n in range(bs)], np.float64).astype(np.float32)
        t = torch.from_numpy(t32)
        w = torch.from_numpy(cond_weights(M, slot_of, idx[s], kept[s], dropped[s]))
        xt = (1 - t)[:, None, None, None] * x0 + t[:, None, None, None] * eps
        wu = min(1.0, (s + 1) / cfg["warmup"])
        opt.param_groups[0]["lr"] = cfg["lr"] * wu
        opt.param_groups[1]["lr"] = cfg["lr_emb"] * wu
        v = model(xt, torch.from_numpy(temb_np(t32)), w)
        loss = F.mse_loss(v, eps - x0)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        gn = torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        d = min(cfg["ema"], (1 + s) / (10 + s))
        with torch.no_grad():
            torch._foreach_lerp_(list(ema.parameters()), list(model.parameters()), 1 - d)
        losses.append(float(loss))
        gns.append(float(gn))
        log(f"step {s} loss {losses[-1]:.6f} grad-norm {gns[-1]:.4f}")
    return losses, gns, model, ema


def fixture(a):
    lr_emb = a.lr_emb if a.lr_emb > 0 else 1e-4                  # default: lr_emb == lr, the old trajectory (fixtures/tag<res>)
    out = HERE / "fixtures" / (f"tag{a.res}" if a.lr_emb <= 0 else f"tag{a.res}_emb")
    out.mkdir(parents=True, exist_ok=True)
    man = json.loads(get(DATA + "/manifest.json"))
    names, slots, T = man["names"], man["slots"], len(man["names"])
    sh = man["shards"][0]
    body = get(DATA + "/" + sh["file"])
    assert hashlib.sha256(body).hexdigest() == sh["sha256"], "shard-00 sha256"
    tg = get(DATA + "/" + man["tags"]["file"])
    assert hashlib.sha256(tg).hexdigest() == man["tags"]["sha256"], "tags.bin sha256"
    n = a.n
    img = np.frombuffer(body, np.uint8).reshape(sh["count"], 64, 64, 3)[:n]
    k = 64 // a.res
    small = img.reshape(n, a.res, k, a.res, k, 3).astype(np.float32).mean((2, 4)).round().astype(np.uint8)
    M = np.frombuffer(tg, np.uint8).reshape(man["n"], T)[:n].copy()
    (out / "shard-00.bin").write_bytes(small.tobytes())
    (out / "tags.bin").write_bytes(M.tobytes())
    fm = {"n": n, "per_shard": n, "shapes": {"img": [a.res, a.res, 3], "dtype": "uint8", "layout": "NHWC"},
          "shards": [{"file": "shard-00.bin", "start": 0, "count": n, "bytes": small.nbytes}],
          "tags": {"file": "tags.bin", "shape": [n, T], "bytes": M.nbytes}, "names": names, "slots": slots, "slot_order": man["slot_order"]}
    (out / "manifest.json").write_text(json.dumps(fm))
    tw = out / "teacher.bin"
    if not tw.exists():
        tw.write_bytes(get(TEACHER))
    cfg = {"res": a.res, "bs": a.bs, "micro": a.micro or a.bs, "steps": a.steps, "seed": a.seed, "lr": 1e-4, "lr_emb": lr_emb, "warmup": a.warmup, "ema": 0.999,
           "keep": 0.5, "drop": 0.1, "T": T}
    sched = write_schedule(out / "schedule", a.seed, a.steps, a.bs, n)
    slot_ids = sorted(set(slots), key=slots.index)
    slot_of = np.array([slot_ids.index(s) for s in slots])
    sd = teacher_init(tw, HERE / "web/model/manifest.json", names, slots)
    torch.manual_seed(0)
    t0 = time.time()
    losses, gns, model, ema = replay(sd, T, cfg, sched, M, slot_of, small)
    pn = [nm for nm, _ in model.named_parameters()]
    flat = np.concatenate([ema.state_dict()[nm].numpy().ravel() for nm in pn]).astype(np.float32)
    flat.tofile(out / "ema.bin")
    cfg["names"] = pn
    cfg["sizes"] = [int(ema.state_dict()[nm].numel()) for nm in pn]
    (out / "ref.json").write_text(json.dumps({"cfg": cfg, "loss": losses, "grad_norm": gns, "seconds": time.time() - t0}))
    print(f"wrote {out}: {a.steps} steps, losses {losses[0]:.5f} .. {losses[-1]:.5f}, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["schedule", "fixture"])
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--steps", type=int, default=10)
    ap.add_argument("--bs", type=int, default=4)
    ap.add_argument("--micro", type=int, default=0)
    ap.add_argument("--res", type=int, default=32)
    ap.add_argument("--warmup", type=int, default=2)
    ap.add_argument("--n", type=int, default=64)
    ap.add_argument("--out", default="")
    ap.add_argument("--lr-emb", dest="lr_emb", type=float, default=0, help="cls.weight learning rate; 0 (default) = same as lr, fixture in fixtures/tag<res>; else fixtures/tag<res>_emb")
    a = ap.parse_args()
    if a.cmd == "schedule":
        write_schedule(Path(a.out), a.seed, a.steps, a.bs, a.n if a.n != 64 else 15803)
        print("wrote", a.out)
    else:
        fixture(a)
