"""Does a small monocular depth model predict the order Unlimited-SVG painted in?

For each named top-level group in the model's SVG, rasterise the group's shapes to a mask
(in the painting's own pixel frame), take the median predicted depth under it, and compare
the far-to-near ranking with the order the groups were written (Spearman rho).

Usage: python3 depth_order.py IMAGE SVG OUT_JSON
"""
import json, re, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from scipy.stats import spearmanr
from transformers import pipeline

img_path, svg_path, out_path = sys.argv[1:4]
here = Path(__file__).resolve().parent
img = Image.open(img_path).convert("RGB")
W, H = img.size

depth = pipeline("depth-estimation", model="depth-anything/Depth-Anything-V2-Small-hf", device="cpu")
d = np.asarray(depth(img)["predicted_depth"].squeeze(), dtype=np.float32)
d = np.asarray(Image.fromarray(d).resize((W, H), Image.BILINEAR))  # larger = nearer (relative inverse depth)

svg = Path(svg_path).read_text()
# The model pads the image into a square 1024 canvas; map the painting's frame back.
scale = 1024 / max(W, H)
vw, vh = W * scale, H * scale
ox, oy = (1024 - vw) / 2, (1024 - vh) / 2
masks_js = here / "group_masks.js"
with tempfile.TemporaryDirectory() as t:
    res = subprocess.run(["node", str(masks_js), svg_path, t, str(ox), str(oy), str(vw), str(vh), str(W), str(H)],
                         capture_output=True, text=True, check=True)
    groups = json.loads(res.stdout)
    rows = []
    for i, g in enumerate(groups):
        m = np.asarray(Image.open(Path(t) / f"{i}.png").convert("L")) > 127
        if m.sum() < 50:
            continue
        rows.append(dict(group=g, order=i, coverage=round(float(m.mean()), 4),
                         nearness=round(float(np.median(d[m])), 3)))

rho, p = spearmanr([r["order"] for r in rows], [r["nearness"] for r in rows])
out = dict(model="depth-anything/Depth-Anything-V2-Small-hf", groups=rows,
           spearman_order_vs_nearness=round(float(rho), 3), p=round(float(p), 4), n=len(rows))
Path(out_path).write_text(json.dumps(out, indent=2))
for r in rows:
    print(f"{r['order']:2d} {r['group']:28s} near {r['nearness']:6.2f}  cover {r['coverage']:.3f}")
print(f"spearman(order, nearness) = {rho:.3f}  p = {p:.4f}  n = {len(rows)}")
