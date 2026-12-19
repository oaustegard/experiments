"""PSNR of the bridge's student and teacher samples against PyTorch on the same exported f16 weights and noise.

    python3 run/compare_student.py RESULT_DIR NOISE.npy STUDENT_DIR [OUT.json] [TEACHER_DIR=web/model]

RESULT_DIR is `gpu_bridge.py fetch --out` output of bridge/student_job.js: img_s1, img_s2, img_s4 (student, class 0,
guidance 1, 1/2/4 steps) and img_t24 (teacher, 24 steps, guidance 1.5), all from NOISE. Each torch reference
loads the weights.bin the GPU ran (export.load_bin), so the check cannot drift from the page's inputs.
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch

here = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(here / "train"))
from export import load_bin  # noqa: E402
from model import sample  # noqa: E402

res, noise = Path(sys.argv[1]), torch.from_numpy(np.load(sys.argv[2]).reshape(1, 3, 64, 64))
sdir = Path(sys.argv[3])
tdir = Path(sys.argv[5]) if len(sys.argv) > 5 else here / "web/model"
stu = load_bin(sdir / "weights.bin", sdir / "manifest.json")
tea = load_bin(tdir / "weights.bin", tdir / "manifest.json")
out = {}
for key, m, steps, cfg in [("img_s1", stu, 1, 1.0), ("img_s2", stu, 2, 1.0), ("img_s4", stu, 4, 1.0), ("img_t24", tea, 24, 1.5)]:
    gpu = np.load(res / f"{key}.npy").reshape(3, 64, 64).clip(-1, 1)
    ref = sample(m, torch.tensor([0]), 64, 64, steps=steps, cfg=cfg, noise=noise)[0].numpy()
    mse = float(((gpu - ref) ** 2).mean())
    out[key] = {"psnr_db": 10 * np.log10(4 / mse) if mse > 0 else float("inf"), "max_abs": float(np.abs(gpu - ref).max())}
print(json.dumps(out, indent=1))
if len(sys.argv) > 4:
    Path(sys.argv[4]).write_text(json.dumps(out, indent=1))
