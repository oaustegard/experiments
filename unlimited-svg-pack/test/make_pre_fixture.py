"""Fixture for test/check_pre.mjs: PIL's answer to the model's image preprocessing, for synthetic images.

    python3 test/make_pre_fixture.py out/pre [--sizes 512 2048]

The pipeline is the one in modeling_unlimitedsvg.py and the model README, written out:

    ImageOps.pad(flatten_alpha(ImageOps.exif_transpose(img)), (S, S), method=BICUBIC, color=(127, 127, 127))
    -> ToTensor() -> Normalize(0.5, 0.5)            (the model then casts to bfloat16)

Writes, per image NAME: NAME.rgba (the straight-alpha RGBA bytes a decoder gives the page, after the EXIF
transpose; the input of toPixels) and NAME.S<S>.rgb (the padded uint8 image PIL makes), plus lut_f32.bin and
lut_bf16.bin (the normalization of each of the 256 byte values, by torchvision's own ToTensor and Normalize) and
index.json. Normalization is elementwise, so the reference tensor is lut[padded]; the script asserts that on
three images against the full torchvision transform.
"""
import argparse
import io
import json
from pathlib import Path

import numpy as np
import torch
from PIL import Image, ImageDraw, ImageOps
from torchvision import transforms


def flatten_alpha(image):
    """Composite transparent pixels onto white so they do not turn black (the README's function, verbatim)."""
    if image.mode not in ("RGBA", "LA", "PA") and "transparency" not in image.info:
        return image.convert("RGB")
    rgba = image.convert("RGBA")
    white = Image.new("RGB", rgba.size, (255, 255, 255))
    white.paste(rgba, mask=rgba.getchannel("A"))
    return white


def content(w, h, seed):
    """Something with edges, gradients, thin lines and noise, so the resampler's ringing and clipping show."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:h, 0:w]
    base = np.stack([(xx * 255 / max(w - 1, 1)), (yy * 255 / max(h - 1, 1)), ((xx + yy) * 255 / max(w + h - 2, 1))], -1)
    img = Image.fromarray(base.astype(np.uint8), "RGB")
    d = ImageDraw.Draw(img)
    for _ in range(14):
        x0, y0 = int(rng.integers(0, w)), int(rng.integers(0, h))
        x1, y1 = x0 + int(rng.integers(3, max(w // 3, 5))), y0 + int(rng.integers(3, max(h // 3, 5)))
        col = tuple(int(v) for v in rng.choice([0, 255], 3))
        (d.rectangle if rng.random() < 0.5 else d.ellipse)([x0, y0, x1, y1], fill=col, outline=(0, 0, 0))
    for _ in range(25):
        d.line([int(rng.integers(0, w)), int(rng.integers(0, h)), int(rng.integers(0, w)), int(rng.integers(0, h))],
               fill=tuple(int(v) for v in rng.integers(0, 256, 3)), width=int(rng.integers(1, 3)))
    a = np.asarray(img).astype(np.int16)
    noise = rng.integers(-24, 25, a.shape)
    noise[rng.random(a.shape[:2]) < 0.8] = 0
    return Image.fromarray(np.clip(a + noise, 0, 255).astype(np.uint8), "RGB")


def make_cases():
    cases = []

    def add(name, img, note, **extra):
        cases.append(dict(name=name, img=img, note=note, **extra))

    add("wide_rgb", content(1600, 900, 1), "16:9, larger than 512, smaller than 2048")
    add("tall_rgb", content(700, 1900, 2), "portrait 700 x 1900")
    add("small_square", content(200, 200, 3), "smaller than both sizes, square")
    add("large_rgb", content(3000, 2000, 4), "larger than both sizes, 3:2")
    add("odd_513x257", content(513, 257, 5), "odd sizes, rounding of the contained height")
    add("exact_512", content(512, 512, 6), "exactly 512 (no resize at S = 512)")
    rgba = content(640, 480, 7).convert("RGBA")
    al = np.zeros((480, 640), np.uint8)
    al[:, :] = np.linspace(0, 255, 640, dtype=np.uint8)[None, :]
    al[:120, :] = 255
    al[120:200, :] = 0
    al[200:300, 100:300] = 77
    rgba.putalpha(Image.fromarray(al, "L"))
    add("alpha_rgba", rgba, "RGBA with opaque, transparent, constant and graded alpha")
    pal = content(321, 241, 8).convert("P", palette=Image.Palette.ADAPTIVE, colors=64)
    pal.info["transparency"] = 3
    add("palette_transparent", pal, "mode P with a transparent palette index")
    add("gray_L", content(777, 555, 9).convert("L"), "mode L")
    la = content(300, 500, 10).convert("LA")
    la.putalpha(Image.fromarray(np.tile(np.linspace(30, 255, 300, dtype=np.uint8), (500, 1)), "L"))
    add("gray_alpha_LA", la, "mode LA, graded alpha")
    add("tall_strip_1200x4000", content(1200, 4000, 14), "height shrinks by more than twice the width at S = 2048 (PIL runs the vertical pass first)")
    add("wide_strip", content(1500, 100, 11), "aspect 15:1")
    add("sliver_3000x2", content(3000, 2, 12), "contains to zero rows at S = 512 (all gray)")
    jpg = content(300, 200, 13)
    ex = Image.Exif()
    ex[0x0112] = 6   # stored 300 x 200, to be shown rotated 90 degrees clockwise: 200 x 300
    add("exif_rot6", jpg, "EXIF orientation 6 (exif_transpose turns 300 x 200 into 200 x 300)", exif=ex.tobytes())
    rng = np.random.default_rng(99)
    for i in range(30):   # random sizes and aspect ratios, at S = 256 only
        w, h = (int(v) for v in np.exp(rng.uniform(np.log(6), np.log(2600), 2)))
        add(f"fuzz_{i:02d}_{w}x{h}", content(w, h, 100 + i), "random size", sizes=[256])
    return cases


def lut(bf16):
    """The 256 byte values through torchvision's ToTensor and Normalize(0.5, 0.5), as the model's BasicImageTransform does."""
    v = np.arange(256, dtype=np.uint8)
    im = Image.fromarray(np.stack([v.reshape(16, 16)] * 3, -1), "RGB")
    t = transforms.Compose([transforms.ToTensor(), transforms.Normalize((0.5, 0.5, 0.5), (0.5, 0.5, 0.5))])(im)
    if bf16:
        t = t.to(torch.bfloat16).float()
    return t[0].reshape(256).numpy().astype("<f4")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--sizes", type=int, nargs="+", default=[512, 2048])
    args = ap.parse_args()
    out = Path(args.out)
    (out / "src").mkdir(parents=True, exist_ok=True)
    l32, l16 = lut(False), lut(True)
    l32.tofile(out / "lut_f32.bin")
    l16.tofile(out / "lut_bf16.bin")
    tf = transforms.Compose([transforms.ToTensor(), transforms.Normalize((0.5, 0.5, 0.5), (0.5, 0.5, 0.5))])
    index = []
    for c in make_cases():
        name, img = c["name"], c["img"]
        # round trip through a file, as a user's image arrives (the palette, LA and EXIF cases keep their format)
        buf = io.BytesIO()
        if "exif" in c:
            img.save(buf, "PNG", exif=c["exif"])   # PNG carries the eXIf chunk; PIL reads it back
        else:
            img.save(buf, "PNG")
        (out / "src" / f"{name}.png").write_bytes(buf.getvalue())
        with Image.open(out / "src" / f"{name}.png") as im:
            im.load()
            mode = im.mode
            im = ImageOps.exif_transpose(im)
            rgba = np.asarray(im.convert("RGBA"), np.uint8)   # what a decoder hands the page
            h, w = rgba.shape[:2]
            rgba.tofile(out / f"{name}.rgba")
            flat = flatten_alpha(im)
            sizes = c.get("sizes", args.sizes)
            row = dict(name=name, width=w, height=h, mode=mode, note=c["note"], sizes=sizes)
            for S in sizes:
                padded = ImageOps.pad(flat, (S, S), method=Image.Resampling.BICUBIC, color=(127, 127, 127))
                arr = np.asarray(padded, np.uint8)
                arr.tofile(out / f"{name}.S{S}.rgb")
                if name in ("alpha_rgba", "wide_rgb", "sliver_3000x2") and S == min(args.sizes):
                    full = tf(padded).numpy()                      # [3, S, S], the real transform
                    mine = l32[arr].transpose(2, 0, 1)             # lut[padded]
                    assert np.array_equal(full, mine), f"LUT shortcut differs from ToTensor+Normalize on {name}"
            index.append(row)
            print(name, (w, h), mode, c["note"])
    (out / "index.json").write_text(json.dumps(index, indent=1))


if __name__ == "__main__":
    main()
