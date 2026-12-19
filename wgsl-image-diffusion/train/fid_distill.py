"""FID of the teacher and the distilled student on one footing: same feature extractor, sample count and seeds.

    python fid_distill.py --data afhq64.npz --cache fidcache --real-only            # real features, once
    python fid_distill.py --data afhq64.npz --cache fidcache --out res.jsonl --n 5000 \
        --student student_ema.pt --student-steps 1,2,4
    python fid_distill.py --data afhq64.npz --cache fidcache --out res.jsonl --n 5000 \
        --teacher web/model --teacher-configs 1.5:24,2:24

Features are clean-fid's Inception ("clean" mode: PIL bicubic resize to 299) over PNGs, against every
training image, as train/eval.py did for the teacher's published numbers; the Frechet distance is computed
here because clean-fid 0.1.35's sqrtm(disp=False) fails on current scipy. Samples are class-balanced
(class = index mod 3) with noise seeded per batch (seed 1000 + batch start), identical for every model.
The student runs the page's Euler sampler with guidance 1; the teacher with its own guidance.
Appends one JSON record per config to --out.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from eval import frechet, stats, write_pngs  # noqa: E402
from model import UNet, sample  # noqa: E402
from train import grid_png  # noqa: E402


def extractor(dev):
    from cleanfid import fid
    from cleanfid.features import build_feature_extractor
    fmodel = build_feature_extractor("clean", torch.device(dev))
    return lambda d: fid.get_folder_features(str(d), fmodel, num_workers=4 if dev == "cuda" else 0,
                                             batch_size=200, device=torch.device(dev), mode="clean", verbose=False)


def real_stats(data, cache: Path, feats, work: Path):
    rs = cache / "real_stats.npz"
    if not rs.exists():
        cache.mkdir(parents=True, exist_ok=True)
        real = work / "real"
        if not real.exists() or len(list(real.glob("*.png"))) < 100:
            write_pngs(np.load(data)["s64"], real)
        mu, sig = stats(feats(real))
        np.savez(rs, mu=mu, sig=sig)
    z = np.load(rs)
    return z["mu"], z["sig"]


def gen_images(m, n, bs, steps, cfg, dev, nclass):
    ys = torch.arange(n) % nclass
    imgs = []
    for i in range(0, n, bs):
        with torch.autocast("cuda", dtype=torch.float16, enabled=dev == "cuda"):
            x = sample(m, ys[i:i + bs], 64, 64, steps=steps, cfg=cfg, seed=1000 + i, device=dev)
        imgs.append(((x.float() + 1) * 127.5).round().clamp(0, 255).byte().permute(0, 2, 3, 1).cpu().numpy())
    return np.concatenate(imgs)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--cache", required=True, help="dir for real_stats.npz")
    ap.add_argument("--out", default=None)
    ap.add_argument("--work", default="/tmp/fidgen", help="scratch dir for generated PNGs")
    ap.add_argument("--n", type=int, default=5000)
    ap.add_argument("--bs", type=int, default=250)
    ap.add_argument("--real-only", action="store_true")
    ap.add_argument("--student", default=None, help="student_ema.pt (a state_dict) or ckpt.pt")
    ap.add_argument("--student-steps", default="1,2,4")
    ap.add_argument("--teacher", default=None, help="dir with weights.bin + manifest.json")
    ap.add_argument("--teacher-configs", default="1.5:24")
    ap.add_argument("--label", default="")
    ap.add_argument("--grids", default=None, help="dir for an 8-per-class grid per config")
    a = ap.parse_args()
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    feats = extractor(dev)
    mu_r, sig_r = real_stats(a.data, Path(a.cache), feats, Path(a.work))
    if a.real_only:
        print("real stats ready", flush=True)
        return
    runs = []
    if a.student:
        sd = torch.load(a.student, map_location=dev, weights_only=False)
        if "Gema" in sd:
            sd = sd["Gema"]
        nclass = sd["cls.weight"].shape[0] - 1
        m = UNet(nclass).to(dev).eval()
        m.load_state_dict(sd)
        runs += [("student", m, int(k), 1.0, nclass) for k in a.student_steps.split(",")]
    if a.teacher:
        from export import load_bin
        td = Path(a.teacher)
        m = load_bin(td / "weights.bin", td / "manifest.json").to(dev).eval()
        for c in a.teacher_configs.split(","):
            cfg, k = c.split(":")
            runs.append(("teacher", m, int(k), float(cfg), m.nclass))
    for who, m, k, cfg, nclass in runs:
        t0 = time.time()
        imgs = gen_images(m, a.n, a.bs, k, cfg, dev, nclass)
        t1 = time.time()
        d = Path(a.work) / f"{who}_k{k}_cfg{cfg}"
        write_pngs(imgs, d)
        mu, sig = stats(feats(d))
        rec = {"model": who, "label": a.label, "steps": k, "cfg": cfg, "n": a.n,
               "fid": frechet(mu, sig, mu_r, sig_r), "sample_s": t1 - t0, "fid_s": time.time() - t1}
        print(json.dumps(rec), flush=True)
        if a.out:
            with open(a.out, "a") as f:
                f.write(json.dumps(rec) + "\n")
        if a.grids:
            Path(a.grids).mkdir(parents=True, exist_ok=True)
            sel = np.concatenate([imgs[c::nclass][:8] for c in range(nclass)])
            grid_png(torch.from_numpy(sel).permute(0, 3, 1, 2).float() / 127.5 - 1,
                     Path(a.grids) / f"grid_{who}{a.label}_k{k}_cfg{cfg}.png", nrow=8)


if __name__ == "__main__":
    main()
