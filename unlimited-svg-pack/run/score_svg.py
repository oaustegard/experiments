"""Score generated SVGs against their input image: render, compare, and lay out a contact sheet.

    python run/score_svg.py DIR [DIR ...] --out results/quality      # DIR = a ref.py case dir holding meta.json

For each case: the greedy text from meta.json is cut at the last </svg> (a run that hit max_new keeps what it has and
is closed with </svg> so it still renders), rendered with cairosvg at 512 x 512, and compared with the input prepared
the way the model saw it (alpha flattened onto white, ImageOps.pad to a square on gray 127, here at 512). Metrics, over the image's own area only (the
gray padding is left out, since the model may draw it as anything): SSIM
(scikit-image, grayscale, data_range 255) and mean absolute error over RGB in grey levels, plus, per image, what an
empty white SVG scores (the floor: SSIM is high for any mostly white render). Writes <out>.json and
<out>-<image path with / as _>.png (input, then each case's render, labelled). Rendering runs model output through cairosvg, so
run this inside scripts/jail.sh (no network, unprivileged), like the model itself.
"""
import argparse
import io
import json
import re
from pathlib import Path

import cairosvg
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from skimage.metrics import structural_similarity

ROOT = Path(__file__).resolve().parent.parent
R = 512


def prepared_input(path):
    img = Image.open(path)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        img = Image.alpha_composite(bg, img)
    return ImageOps.pad(img.convert("RGB"), (R, R), Image.BICUBIC, color=(127, 127, 127))


def content_box(path):
    """The part of the R x R padded square that holds the image (ImageOps.pad centres it), as a crop box."""
    w, h = Image.open(path).size
    if w >= h:
        ch = round(R * h / w)
        return (0, (R - ch) // 2, R, (R - ch) // 2 + ch)
    cw = round(R * w / h)
    return ((R - cw) // 2, 0, (R - cw) // 2 + cw, R)


def metrics(ref, out, box):
    a, b = ref.crop(box), out.crop(box)
    ssim = structural_similarity(np.asarray(a.convert("L")), np.asarray(b.convert("L")), data_range=255)
    mae = np.abs(np.asarray(a, np.float64) - np.asarray(b, np.float64)).mean()
    return round(float(ssim), 4), round(float(mae), 2)


def render(text):
    end = text.rfind("</svg>")
    svg = text[:end + 6] if end >= 0 else re.sub(r"<[^>]*$", "", text) + "\n</svg>"
    complete = end >= 0
    try:
        png = cairosvg.svg2png(bytestring=svg.encode(), output_width=R, output_height=R, unsafe=False)
        img = Image.open(io.BytesIO(png)).convert("RGBA")
        bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
        return Image.alpha_composite(bg, img).convert("RGB"), complete, None
    except Exception as e:  # noqa: BLE001 - a malformed SVG is a result to report, not a crash
        return None, complete, f"{type(e).__name__}: {e}"[:200]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("dirs", nargs="+")
    ap.add_argument("--out", default=str(ROOT / "results" / "quality"))
    a = ap.parse_args()
    rows, sheets = [], {}
    for d in map(Path, a.dirs):
        meta = json.loads((d / "meta.json").read_text())
        g = meta["greedy"]
        src = ROOT / meta["image"]
        ref = prepared_input(src)
        out, complete, err = render(g["text"])
        row = dict(case=meta["case"], image=meta["image"], scheme=meta["scheme"], S=meta["S"], tokens=g["n"],
                   stopped=g["stopped"], svg_complete=complete, render_error=err,
                   ms_per_token=meta.get("timing", {}).get("ms_per_token"))
        box = content_box(src)
        if out is not None:
            row["ssim"], row["mae"] = metrics(ref, out, box)
        key = meta["image"].replace("/", "_").rsplit(".", 1)[0]
        if key not in sheets:  # floor for this image: what an empty white SVG scores
            white = Image.new("RGB", (R, R), "white")
            ssim, mae = metrics(ref, white, box)
            rows.append(dict(case=f"blank-white:{key}", image=meta["image"], scheme="none", ssim=ssim, mae=mae))
            print(json.dumps(rows[-1]))
        rows.append(row)
        sheets.setdefault(key, [("input", ref)]).append((f"{meta['case']}  ssim {row.get('ssim', '-')}", out))
        print(json.dumps(row))
    outp = Path(a.out)
    outp.parent.mkdir(parents=True, exist_ok=True)
    outp.with_suffix(".json").write_text(json.dumps(rows, indent=1))
    for stem, tiles in sheets.items():
        W = 256
        sheet = Image.new("RGB", (W * len(tiles), W + 24), "white")
        dr = ImageDraw.Draw(sheet)
        for i, (label, im) in enumerate(tiles):
            if im is not None:
                sheet.paste(im.resize((W, W), Image.BICUBIC), (i * W, 24))
            else:
                dr.text((i * W + 8, 120), "render failed", fill="red")
            dr.text((i * W + 4, 6), label, fill="black")
        sheet.save(f"{outp}-{stem}.png")


if __name__ == "__main__":
    main()
