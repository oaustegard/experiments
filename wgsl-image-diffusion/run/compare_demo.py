"""Parity and grid for bridge/demo_job.js: the bridge's student 2-step sample and its 256 upscale against torch.

    python3 scripts/gpu_bridge.py fetch JOB --out RESULT_DIR > RESULT_DIR/fetch.json
    python3 -I run/compare_demo.py RESULT_DIR NOISE.npy STUDENT_DIR UPSAMPLER_CKPT OUT_PREFIX

Torch runs the student weights.bin the GPU ran (export.load_bin) from NOISE, then the upsampler checkpoint on the
GPU's own 64x64 sample, so the upscale check is independent of the sampler's small drift. Writes OUT_PREFIX.json
(PSNR per stage, timings) and OUT_PREFIX_grid256.png / _grid64.png.
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image

here = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(here / "train"))
from export import load_bin  # noqa: E402
from model import sample  # noqa: E402
from upsample import Upsampler  # noqa: E402

res, noise, sdir, ckpt, pre = Path(sys.argv[1]), np.load(sys.argv[2]), Path(sys.argv[3]), sys.argv[4], sys.argv[5]
psnr = lambda a, b: float(10 * np.log10(4 / ((a - b) ** 2).mean()))  # noqa: E731  (range [-1, 1])
stu = load_bin(sdir / "weights.bin", sdir / "manifest.json")
gpu64 = np.load(res / "img_s2.npy").reshape(3, 64, 64)
ref64 = sample(stu, torch.tensor([0]), 64, 64, steps=2, cfg=1.0, noise=torch.from_numpy(noise.reshape(1, 3, 64, 64)))[0].numpy()
up = Upsampler().eval()
sd = torch.load(ckpt, map_location="cpu", weights_only=False)
up.load_state_dict(sd.get("Gema", sd))
with torch.no_grad():
    ref256 = up(torch.from_numpy(gpu64.copy())[None])[0].numpy()
gpu256 = np.load(res / "up_s2.npy").reshape(3, 256, 256)
fj = res / "fetch.json"                               # `gpu_bridge.py fetch --out RESULT_DIR > RESULT_DIR/fetch.json`
meta = json.loads(fj.read_text()).get("outputs", {}) if fj.exists() else {}
out = {"student2_psnr_db": psnr(gpu64.clip(-1, 1), ref64), "upscale_psnr_db": psnr(gpu256, ref256),
       "upscale_max_abs": float(np.abs(gpu256 - ref256).max()), "runs": meta.get("runs"), "adapter": json.loads(fj.read_text()).get("adapter") if fj.exists() else None,
       "grid_shape": meta.get("grid_shape")}
Path(pre + ".json").write_text(json.dumps(out, indent=1))
g = meta.get("grid_shape") or {"rows": 3, "cols": 4}
for S in (64, 256):
    a = np.load(res / f"grid{S}.npy").reshape(g["rows"] * S, g["cols"] * S, 3)
    Image.fromarray(a.astype(np.uint8)).save(pre + f"_grid{S}.png")
print(json.dumps({k: v for k, v in out.items() if k != "runs"}, indent=1))
for r in out["runs"] or []:
    print(r["net"], r["steps"], "sample", round(r["median_ms"], 1), "ms; upscale", round(r["upscale_median_ms"], 1), "ms")
