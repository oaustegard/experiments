"""Fine-tune the animal model to take a set of tags instead of a class: a gpu-bridge native-runner job (PyTorch-MPS
on Oskar's Mac), one ~25-minute leg per job, resuming from a state kept in the runner's HF cache.

    python3 scripts/gpu_bridge.py submit-py train/tagtrain.py --id tag-1 --network --timeout 1800000 \
        --input model=train/model.py --input export=train/export.py --input tags=results/tags/afhq_tags.npz \
        --input vocab=results/tags/vocab.json --input cfg=CFG.json

The tag model is the same UNet with one class-embedding row per tag (results/tags/vocab.json, T rows) plus the null
row: a photo's conditioning is the sum of its tags' rows, so the page's sampler, which already sums weighted class
rows, runs it unchanged with weights 1 on the chosen tags. Training keeps each tag slot (species, breed, colours, ...)
with probability --keep and drops all of them 10% of the time (the null row, for guidance), so a prompt with only
some slots chosen is in distribution. Starts from the teacher's exported weights (R2): every layer copied, the
species rows from the old cat / dog / wild rows, the other tag rows zero, the null row from the old null row.

cfg.json: {minutes (default 25), bs (64), lr (1e-4), lr_emb (3e-3, cls.weight only), ema (0.999), keep (0.5), steps (stop at this step), export
(write weights.bin + manifest.json to the result), fresh (ignore the saved state)}. Writes result.json (step,
loss, s/step, device) and samples.png: rows of fixed prompts, 20 guided steps at guidance 2 from the EMA weights.
"""
import json
import math
import os
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

JOB_IN, JOB_OUT = Path(os.environ.get("JOB_IN", ".")), Path(os.environ.get("JOB_OUT", "out"))
sys.path.insert(0, str(JOB_IN))
from model import UNet  # noqa: E402
from export import load_bin, write_weights  # noqa: E402

R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev"
TEACHER = R2 + "/models/wgsl-image-diffusion/model/weights.bin"
MANIFEST = "https://raw.githubusercontent.com/oaustegard/experiments/main/wgsl-image-diffusion/web/model/manifest.json"
DATA = R2 + "/data/wgsl-image-diffusion/afhq64.npz"
CACHE = Path(os.environ.get("HF_HOME", "cache")) / "wid-tags"
PROMPTS = [["cat"], ["dog"], ["tiger"], ["fox"], ["cat", "black", "green eyes"], ["cat", "ginger", "tabby"],
           ["dog", "golden retriever"], ["dog", "tongue out"], ["wolf", "snow"], ["lion", "dry grass"],
           ["cat", "young", "blue eyes"], ["dog", "black", "white", "border collie"]]


def fetch(url, dest):
    if not dest.exists():
        dest.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "wid-tagtrain/1"})
        with urllib.request.urlopen(req, timeout=600) as r, open(str(dest) + ".tmp", "wb") as f:
            f.write(r.read())
        os.replace(str(dest) + ".tmp", dest)
    return dest


def main():
    cfg = json.loads((JOB_IN / "cfg.json").read_text()) if (JOB_IN / "cfg.json").exists() else {}
    t_start = time.time()
    budget = 60 * cfg.get("minutes", 25)
    dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
    JOB_OUT.mkdir(parents=True, exist_ok=True)
    vocab = json.loads((JOB_IN / "vocab.json").read_text())
    names, slots = vocab["names"], vocab["slots"]
    T = len(names)
    M = torch.from_numpy(np.load(JOB_IN / "afhq_tags.npz")["tags"]).float()
    z = np.load(fetch(DATA, CACHE / "afhq64.npz"))
    X = torch.from_numpy(z["s64"]).to(dev)                    # N x 64 x 64 x 3 uint8
    N = len(X)
    assert M.shape == (N, T), (M.shape, N, T)
    slot_ids = sorted(set(slots), key=slots.index)
    slot_of = torch.tensor([slot_ids.index(s) for s in slots])

    model = UNet(T).to(dev)
    ema = UNet(T).to(dev).requires_grad_(False)
    # two parameter groups: the class-embedding rows (cls.weight) at lr_emb, everything else at lr
    others = [p for n, p in model.named_parameters() if n != "cls.weight"]
    opt = torch.optim.AdamW([{"params": others, "lr": cfg.get("lr", 1e-4)}, {"params": [model.cls.weight], "lr": cfg.get("lr_emb", 3e-3)}],
                            betas=(0.9, 0.99), weight_decay=0.0)
    state = CACHE / "state.pt"
    step = 0
    if state.exists() and not cfg.get("fresh"):
        s = torch.load(state, map_location=dev, weights_only=False)
        model.load_state_dict(s["model"]); ema.load_state_dict(s["ema"])
        if len(s["opt"]["param_groups"]) == len(opt.param_groups):
            opt.load_state_dict(s["opt"])
        else:                                                    # state saved with one group: move its moments across by parameter
            old = torch.optim.AdamW(model.parameters(), lr=1e-4, betas=(0.9, 0.99), weight_decay=0.0)
            old.load_state_dict(s["opt"])
            for p_ in model.parameters():
                if p_ in old.state:
                    opt.state[p_] = old.state[p_]
        step = s["step"]
        print(f"resumed at {step}", flush=True)
    else:
        teacher = load_bin(fetch(TEACHER, CACHE / "teacher.bin"), fetch(MANIFEST, CACHE / "teacher_manifest.json"))
        sd = {k: v for k, v in teacher.state_dict().items() if k != "cls.weight"}
        old = teacher.cls.weight.data                            # cat, dog, wild, null
        new = torch.zeros(T + 1, old.shape[1])
        for j, (s, n) in enumerate(zip(slots, names)):
            if s == "species":
                new[j] = old[0] if n == "cat" else old[1] if n == "dog" else old[2]
        new[T] = old[3]
        sd["cls.weight"] = new
        model.load_state_dict(sd)
        print("initialised from the teacher", flush=True)
    if step == 0:
        ema.load_state_dict(model.state_dict())

    gen = torch.Generator().manual_seed(1234 + step)
    bs, keep = cfg.get("bs", 64), cfg.get("keep", 0.5)
    stop_at = cfg.get("steps", 10 ** 9)
    losses, t0 = [], time.time()
    model.train()
    while step < stop_at and time.time() - t_start < budget:
        idx = torch.randint(N, (bs,), generator=gen)
        x0 = X[idx.to(dev)].permute(0, 3, 1, 2).float() / 127.5 - 1
        flip = (torch.rand(bs, generator=gen) < 0.5).to(dev)[:, None, None, None]
        x0 = torch.where(flip, x0.flip(3), x0)
        kept = torch.rand(bs, len(slot_ids), generator=gen) < keep           # which slots this sample keeps
        w = M[idx] * kept[:, slot_of]
        none = (torch.rand(bs, generator=gen) < 0.1) | (w.sum(1) == 0)
        w = torch.cat([w * (~none)[:, None], none[:, None].float()], 1).to(dev)
        t = torch.sigmoid(torch.randn(bs, generator=gen)).to(dev)
        eps = torch.randn(x0.shape, generator=gen).to(dev)
        xt = (1 - t)[:, None, None, None] * x0 + t[:, None, None, None] * eps
        wu = min(1.0, (step + 1) / 200)
        opt.param_groups[0]["lr"] = cfg.get("lr", 1e-4) * wu
        opt.param_groups[1]["lr"] = cfg.get("lr_emb", 3e-3) * wu
        loss = F.mse_loss(model(xt, t, w), eps - x0)
        opt.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        d = min(cfg.get("ema", 0.999), (1 + step) / (10 + step))
        with torch.no_grad():
            torch._foreach_lerp_(list(ema.parameters()), list(model.parameters()), 1 - d)
        step += 1
        losses.append(float(loss))
        if step % 100 == 0:
            print(f"step {step} loss {np.mean(losses[-100:]):.4f} {(time.time() - t0) / len(losses):.3f} s/step", flush=True)
    s_per_step = (time.time() - t0) / max(1, len(losses))
    CACHE.mkdir(parents=True, exist_ok=True)
    torch.save({"model": model.state_dict(), "ema": ema.state_dict(), "opt": opt.state_dict(), "step": step},
               str(state) + ".tmp")
    os.replace(str(state) + ".tmp", state)

    # samples from the EMA weights: one row per prompt, four seeds
    ema.eval()
    rows = []
    with torch.no_grad():
        for p in PROMPTS:
            w = torch.zeros(4, T + 1)
            for n in p:
                w[:, names.index(n)] = 1
            null = torch.zeros(4, T + 1); null[:, T] = 1
            g = torch.Generator().manual_seed(7)
            x = torch.randn(4, 3, 64, 64, generator=g).to(dev)
            w, null = w.to(dev), null.to(dev)
            for i in range(20):
                ta, tb = 1 - i / 20, 1 - (i + 1) / 20
                tt = torch.full((4,), ta, device=dev)
                v2 = ema(torch.cat([x, x]), torch.cat([tt, tt]), torch.cat([w, null]))
                vc, vu = v2.chunk(2)
                x = x + (tb - ta) * (vu + 2.0 * (vc - vu))
            rows.append(((x.clamp(-1, 1) + 1) * 127.5).round().byte().permute(0, 2, 3, 1).cpu().numpy())
    grid = np.concatenate([np.concatenate(list(r), 1) for r in rows], 0)
    try:
        from PIL import Image
        Image.fromarray(grid).save(JOB_OUT / "samples.png")
    except ImportError:
        np.save(JOB_OUT / "samples.npy", grid)
    if cfg.get("export"):
        write_weights({k: v.float().cpu() for k, v in ema.state_dict().items()}, JOB_OUT, names=names)
    res = {"step": step, "steps_this_job": len(losses), "loss_mean_last500": float(np.mean(losses[-500:])) if losses else None,
           "loss_first100": float(np.mean(losses[:100])) if losses else None, "s_per_step": s_per_step,
           "device": str(dev), "torch": torch.__version__, "bs": bs, "prompts": [" ".join(p) for p in PROMPTS],
           "T": T}
    (JOB_OUT / "result.json").write_text(json.dumps(res))
    print(json.dumps(res), flush=True)


if __name__ == "__main__":
    main()
