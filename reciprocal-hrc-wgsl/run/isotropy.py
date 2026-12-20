"""A small light in empty space, measured on circles around it against the exact far field. For an opaque square
source of side s and radiance 1, the 2D fluence at distance r in direction theta is W(theta)/r, where
W = s(|cos| + |sin|) is the source's projected width, so rho = G r / W should be 1 at every angle. Its spread
over angle is the ray-pattern error (spokes); its mean is the brightness bias. Writes results/isotropy.json."""
import json
import math
import sys
from pathlib import Path

import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from reference import grad_field

torch.set_default_dtype(torch.float64)
N, s = 128, 2
c = N // 2
e = torch.zeros(1, N, N); T = torch.ones(1, N, N)
e[0, c - 1:c + 1, c - 1:c + 1] = 1.0
T[0, c - 1:c + 1, c - 1:c + 1] = 0.0
out = {"N": N, "source": "2x2 opaque square, radiance 1, centre", "modes": {}}
for mode in ("ref", "tent", "tent0"):
    G = grad_field(e, T, mode)[0]
    rows = {}
    for r in (16, 32, 48):
        rho = []
        for k in range(720):
            th = 2 * math.pi * (k + 0.5) / 720
            x = c - 0.5 + r * math.cos(th); y = c - 0.5 + r * math.sin(th)
            x0, y0 = math.floor(x), math.floor(y); fx, fy = x - x0, y - y0
            v = (G[y0, x0] * (1 - fx) * (1 - fy) + G[y0, x0 + 1] * fx * (1 - fy)
                 + G[y0 + 1, x0] * (1 - fx) * fy + G[y0 + 1, x0 + 1] * fx * fy)
            rho.append(float(v) * r / (s * (abs(math.cos(th)) + abs(math.sin(th)))))
        t = torch.tensor(rho)
        rows[str(r)] = {"mean": round(float(t.mean()), 5), "std": round(float(t.std()), 5),
                        "max_dev": round(float((t - 1).abs().max()), 5)}
    out["modes"][mode] = rows
    print(mode, json.dumps(rows))
(Path(__file__).resolve().parent.parent / "results" / "isotropy.json").write_text(json.dumps(out, indent=1))
