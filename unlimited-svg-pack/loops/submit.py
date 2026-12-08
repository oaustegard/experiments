"""Send the loop-hunt images to the GPU Bridge, a few per job (loops/job.js runs them on the laptop's GPU).

    python3 loops/submit.py [--per 4] [--max-tokens 31708] [--prefix loops1] [--dry]

Each image is decoded here with EXIF orientation applied and sent as RGBA bytes; the job resizes it to 2048 x 2048
with web/preprocess.js, as the page does. Images over 2048 px on the long side are first shrunk to 2048 here
(Lanczos), which keeps each job's input under 17 MB.
"""
import argparse, json, subprocess, sys, tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
IMGS = ROOT / "out" / "loops" / "imgs"
BRIDGE = Path("/home/user/claude-workspace/scripts/gpu_bridge.py")
WEB = "https://austegard.com/experiments/unlimited-svg-pack/web/"
PACK = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/unlimited-svg-pack/q4/"


def rgba(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGBA")
    if max(im.size) > 2048:
        s = 2048 / max(im.size)
        im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    return np.asarray(im, dtype=np.uint8), im.width, im.height


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per", type=int, default=4)
    ap.add_argument("--max-tokens", type=int, default=31708)
    ap.add_argument("--prefix", default="loops1")
    ap.add_argument("--only", default="", help="comma-separated name substrings")
    ap.add_argument("--simplify", default="off", choices=["off", "light", "medium", "strong"])
    ap.add_argument("--capture", default="", help="comma-separated layers whose residual stream to capture")
    ap.add_argument("--every", type=int, default=16)
    ap.add_argument("--web", default=WEB, help="module base URL; a commit-pinned CDN copy loads fresh code in a tab that already imported the site's")
    ap.add_argument("--dry", action="store_true")
    a = ap.parse_args()
    files = sorted(p for p in IMGS.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png"))
    if a.only:
        files = [p for p in files if any(s in p.name for s in a.only.split(","))]
    tmp = Path(tempfile.mkdtemp(prefix="loops-"))
    for j in range(0, len(files), a.per):
        batch = files[j:j + a.per]
        items, inputs = [], []
        for k, p in enumerate(batch):
            arr, w, h = rgba(p)
            key = f"img{k}"
            np.save(tmp / f"{a.prefix}-{j}-{key}.npy", arr.reshape(-1))
            items.append({"key": key, "name": p.stem, "w": w, "h": h})
            inputs += ["--input", f"{key}={tmp / f'{a.prefix}-{j}-{key}.npy'}"]
        meta = {"web": a.web, "pack": PACK, "maxTokens": a.max_tokens, "ngram": 20, "simplify": a.simplify, "items": items}
        if a.capture:
            meta["capture"] = {"layers": [int(x) for x in a.capture.split(",")], "every": a.every}
        jid = f"{a.prefix}-{j // a.per:02d}"
        cmd = [sys.executable, str(BRIDGE), "submit", str(ROOT / "loops" / "job.js"), "--id", jid,
               "--note", f"usvg loops ({a.simplify}): " + ", ".join(i["name"] for i in items), "--timeout", "1800000", "--target", "Mac",
               "--input", "meta=@" + json.dumps(meta)] + inputs
        print(jid, [i["name"] for i in items])
        if not a.dry:
            subprocess.run(cmd, check=True)


if __name__ == "__main__":
    main()
