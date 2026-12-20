"""Light leaking through a straight opaque wall, by wall angle and thickness, per mode. A light fills a strip on one
side; the wall (pixels whose centre is within thickness/2 of a line through the centre) should block everything.
Reports mean fluence behind the wall as a fraction of the mean fluence in front. Writes results/leak.json."""
import json
import math
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference import grad_field

torch.set_default_dtype(torch.float64)
N = 64
ys, xs = torch.meshgrid(torch.arange(N) + 0.5, torch.arange(N) + 0.5, indexing="ij")
out = {"N": N, "cases": []}
for deg in (0, 10, 22.5, 30, 45):
    for thick in (1.0, 2.0):
        th = math.radians(deg)
        nx, ny = math.cos(th), math.sin(th)                      # wall normal
        s = (xs - N / 2) * nx + (ys - N / 2) * ny                # signed distance to the wall line
        e = torch.zeros(1, N, N); T = torch.ones(1, N, N)
        light = (s < -18) & (s > -22)
        e[0][light] = 1.0; T[0][light] = 0.0
        wall = s.abs() <= thick / 2
        T[0][wall] = 0.0
        row = {"deg": deg, "thick": thick}
        for mode in ("ref", "tent"):
            G = grad_field(e, T, mode)[0]
            front = G[(s < -4) & (s > -12)].mean(); back = G[(s > 4) & (s < 12)].mean()
            row[mode] = float(back / front)
        out["cases"].append(row); print(row)
(Path(__file__).resolve().parent.parent / "results" / "leak.json").write_text(json.dumps(out, indent=1))
