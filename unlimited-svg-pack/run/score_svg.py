"""Score generated SVGs against their input image: render, compare, and lay out a contact sheet.

    python run/score_svg.py DIR [DIR ...] --out results/quality      # DIR = a ref.py case dir holding meta.json

For each case: the greedy text from meta.json is cut at the last </svg> (a run that hit max_new keeps what it has and
is closed with </svg> so it still renders), rendered with cairosvg at 512 x 512, and compared with the input prepared
the way the model saw it (alpha flattened onto white, ImageOps.pad to a square on gray 127, here at 512). Metrics: SSIM
(scikit-image, grayscale, data_range 255) and mean absolute error over RGB in grey levels, plus, per image, what an
empty white SVG scores (the floor: SSIM is high for any mostly white render). Writes <out>.json and
<out>-<image stem>.png (input, then each case's render, labelled). Rendering runs model output through cairosvg, so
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
        if out is not None:
            x, y = np.asarray(ref, np.float64), np.asarray(out, np.float64)
            row["ssim"] = round(float(structural_similarity(np.asarray(ref.convert("L")), np.asarray(out.convert("L")),
                                                            data_range=255)), 4)
            row["mae"] = round(float(np.abs(x - y).mean()), 2)
        if src.stem not in sheets:  # floor for this image: what an empty white SVG scores
            white = Image.new("RGB", (R, R), "white")
            rows.append(dict(case=f"blank-white:{src.stem}", image=meta["image"], scheme="none",
                             ssim=round(float(structural_similarity(np.asarray(ref.convert("L")), np.asarray(white.convert("L")),
                                                                    data_range=255)), 4),
                             mae=round(float(np.abs(np.asarray(ref, np.float64) - 255.0).mean()), 2)))
            print(json.dumps(rows[-1]))
        rows.append(row)
        sheets.setdefault(src.stem, [("input", ref)]).append((f"{meta['case']}  ssim {row.get('ssim', '-')}", out))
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
