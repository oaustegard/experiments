"""PP-DocLayoutV4 on its own (transformers 5.25.0, fp32, CPU): regions, classes, reading order, timing.

    python3 run/layout.py IMAGE [IMAGE ...] [--threshold 0.5] [--out results/layout-NAME.json] [--draw out/layout/]

Writes per image: the regions in reading order (label, score, axis-aligned box, quadrilateral), the page geometry
(warp_params) and the forward time. --draw saves the page with numbered boxes.
"""
import argparse
import json
import time
from pathlib import Path

import torch
from PIL import Image, ImageDraw
from transformers import AutoImageProcessor, AutoModelForObjectDetection

HERE = Path(__file__).resolve().parent
HF = HERE.parent / "out" / "hf" / "layout4"


def load(threads=4):
    torch.set_num_threads(threads)
    proc = AutoImageProcessor.from_pretrained(HF)
    model = AutoModelForObjectDetection.from_pretrained(HF, dtype=torch.float32).eval()
    return proc, model


@torch.inference_mode()
def detect(proc, model, image, threshold=0.5):
    t0 = time.time()
    inp = proc(images=image, return_tensors="pt")
    t1 = time.time()
    out = model(**inp)
    t2 = time.time()
    res = proc.post_process_object_detection(out, threshold=threshold, target_sizes=[image.size[::-1]])[0]
    t3 = time.time()
    labels = model.config.id2label
    regions = [{"label": labels[int(l)], "score": round(float(s), 4), "box": [round(float(v), 1) for v in b],
                "quad": [[round(float(x), 1), round(float(y), 1)] for x, y in q], "order": int(o)}
               for s, l, b, q, o in zip(res["scores"], res["labels"], res["boxes"], res["polygon_points"], res["order_seq"])]
    warp = res.get("warp_params")
    return {"regions": regions, "warp_params": warp.tolist() if warp is not None else None,
            "ms": {"pre": round((t1 - t0) * 1000), "forward": round((t2 - t1) * 1000), "post": round((t3 - t2) * 1000)}}


def draw(image, regions, path):
    im = image.copy()
    d = ImageDraw.Draw(im)
    for i, r in enumerate(regions):
        q = [tuple(p) for p in r["quad"]]
        d.polygon(q, outline=(220, 40, 40), width=3)
        d.text((q[0][0] + 4, q[0][1] + 2), f"{i} {r['label']}", fill=(0, 0, 200))
    im.save(path)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("images", nargs="+")
    ap.add_argument("--threshold", type=float, default=0.5)
    ap.add_argument("--out")
    ap.add_argument("--draw")
    a = ap.parse_args()
    proc, model = load()
    n = sum(p.numel() for p in model.parameters())
    print(f"PP-DocLayoutV4: {n / 1e6:.1f}M parameters")
    allres = {"params": n, "pages": {}}
    for path in a.images:
        image = Image.open(path).convert("RGB")
        r = detect(proc, model, image, a.threshold)
        allres["pages"][path] = r
        print(f"{path} {image.size}: {len(r['regions'])} regions, {r['ms']}, warp {r['warp_params']}")
        for i, g in enumerate(r["regions"]):
            print(f"  {i:2d} {g['label']:18s} {g['score']:.2f} {g['box']}")
        if a.draw:
            Path(a.draw).mkdir(parents=True, exist_ok=True)
            draw(image, r["regions"], Path(a.draw) / (Path(path).stem + ".png"))
    if a.out:
        Path(a.out).write_text(json.dumps(allres, indent=1))
