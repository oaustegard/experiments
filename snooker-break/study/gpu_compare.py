"""Compare the breaks an Apple GPU played (results/mac, a GPU Bridge job) with the double-precision engine."""
import json
from pathlib import Path

import numpy as np

here = Path(__file__).resolve().parent / "results" / "mac"
print("timing:", *json.loads((here / "result.json").read_text())["outputs"]["timing"], sep="\n  ")
gpu, cpu = (np.fromfile(here / f, dtype=np.float32).reshape(-1, 8) for f in ("data.bin", "cpu.bin"))
for name, part in (("end red", slice(0, 1000)), ("third red", slice(1000, 2000))):
    a, b = gpu[part], cpu[part]          # x, y of the white, pot chance (-1 is a foul), ...
    gap = np.hypot(a[:, 0] - b[:, 0], a[:, 1] - b[:, 1])
    print(f"{name}: fouls {np.mean(a[:, 2] < 0):.3f} / {np.mean(b[:, 2] < 0):.3f}, pot chance {a[a[:, 2] >= 0, 2].mean():.4f} / {b[b[:, 2] >= 0, 2].mean():.4f} (GPU / CPU), "
          f"white within 2 cm {np.mean(gap < 0.02):.3f}, within 2 mm {np.mean(gap < 0.002):.3f}")
