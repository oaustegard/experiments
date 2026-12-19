"""Fixture for run/sr_check.mjs: 2 holdout 64x64 images as [-1,1] CHW f32 and torch's upsample.py output.

    python3 -I run/sr_fixture.py CKPT NPZ OUTDIR
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "train"))
import numpy as np, torch  # noqa: E402
from upsample import Upsampler  # noqa: E402

ckpt, npz, out = sys.argv[1:4]
out = Path(out); out.mkdir(parents=True, exist_ok=True)
s64 = np.load(npz)["s64"][-2:]                       # last two images (the tail is the holdout)
x = torch.from_numpy(s64).permute(0, 3, 1, 2).float() / 127.5 - 1
m = Upsampler().eval(); sd = torch.load(ckpt, map_location="cpu", weights_only=False)
m.load_state_dict(sd.get("Gema", sd))
with torch.no_grad(): y = m(x)
x.numpy().astype("<f4").tofile(out / "x.f32"); y.numpy().astype("<f4").tofile(out / "y.f32")
print("fixture", tuple(x.shape), tuple(y.shape))
