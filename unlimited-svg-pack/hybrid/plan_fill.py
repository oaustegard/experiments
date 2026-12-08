"""Model plans, tracer fills: keep Unlimited-SVG's named, back-to-front groups and replace their geometry with a trace
of the photo. An offline proof on finished runs.

    python3 hybrid/plan_fill.py MODEL.svg PHOTO OUTDIR [--k 32] [--res 1024]

1. Each top-level <g id> after </defs> is rendered alone (with the defs) at RES x RES; a pixel belongs to the last
   group that covers it (alpha > 0.5), which is painter's order. That is the model's scene map.
2. The photo, padded to a square on gray 127 as the model saw it, is smoothed (median 5) and quantized with k-means
   (K colours), then split into connected regions per colour. Each region goes to the group that owns most of its
   pixels, so region edges come from the photo, and only the labels come from the model's drawing, which
   tolerates its shape drift.
3. Per group, per colour: contours (OpenCV, holes kept, evenodd) simplified by --eps px (default 1), stroked in their own colour to close the hairline seams, written inside the model's
   <g id> in the model's order.
Writes OUTDIR/{hybrid.svg, groups.png (scene map with names), compare.png (photo | model | hybrid), scores.json}.
Renders model output with cairosvg: run inside scripts/jail.sh.
"""
import argparse, io, json, re
from pathlib import Path

import cairosvg
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy import ndimage
from skimage.metrics import structural_similarity
from sklearn.cluster import MiniBatchKMeans


def split_groups(svg):
    """header (svg open tag + defs), [(id, text)] of top-level groups after </defs>"""
    d = svg.find("</defs>")
    head = svg[:d + 7] if d >= 0 else svg[:svg.find(">") + 1]
    body = svg[len(head):]
    groups, depth, start, gid = [], 0, None, None
    for m in re.finditer(r"<g\b[^>]*?(/?)>|</g>", body):
        if m.group(0).startswith("</g"):
            depth -= 1
            if depth == 0 and start is not None:
                groups.append((gid, body[start:m.end()])); start = None
        elif m.group(1) != "/":
            if depth == 0:
                start = m.start(); gm = re.search(r'id="([^"]+)"', m.group(0)); gid = gm.group(1) if gm else f"g{len(groups)}"
            depth += 1
    return head, groups


def repair(svg):
    """malformed model SVG (mismatched tags, a cut-off attribute), re-serialized by lxml's recovering parser"""
    from lxml import etree
    root = etree.fromstring(svg.encode(), etree.XMLParser(recover=True, resolve_entities=False, no_network=True, huge_tree=True))
    return etree.tostring(root).decode()


def render(svg, res):
    try:
        png = cairosvg.svg2png(bytestring=svg.encode(), output_width=res, output_height=res, unsafe=False)
    except Exception:   # noqa: BLE001 - not well-formed: render the repaired copy, as the page does
        png = cairosvg.svg2png(bytestring=repair(svg).encode(), output_width=res, output_height=res, unsafe=False)
    return np.asarray(Image.open(io.BytesIO(png)).convert("RGBA"))


def padded(path, res):
    img = Image.open(path)
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA"); bg = Image.new("RGBA", img.size, (255, 255, 255, 255)); img = Image.alpha_composite(bg, img)
    w, h = img.size
    box = (0, (res - round(res * h / w)) // 2, res, (res - round(res * h / w)) // 2 + round(res * h / w)) if w >= h else \
          ((res - round(res * w / h)) // 2, 0, (res - round(res * w / h)) // 2 + round(res * w / h), res)
    sq = np.asarray(ImageOps.pad(img.convert("RGB"), (res, res), Image.BICUBIC, color=(127, 127, 127)))
    g = np.abs(sq.astype(int) - 127).max(2) <= 1                   # padding, the model's or baked into the file
    rows, cols = np.flatnonzero(~g.all(1)), np.flatnonzero(~g.all(0))
    box = (max(box[0], cols[0]), max(box[1], rows[0]), min(box[2], cols[-1] + 1), min(box[3], rows[-1] + 1))
    return sq, box


def path_d(mask, eps):
    cs, _ = cv2.findContours(mask.astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in cs:
        c = cv2.approxPolyDP(c, eps, True)[:, 0]
        if len(c) < 3:
            continue
        out.append("M" + " ".join(f"{x} {y}" for x, y in c) + "Z")
    return "".join(out)


def score(a, b, box):
    x0, y0, x1, y1 = box
    A, B = a[y0:y1, x0:x1], b[y0:y1, x0:x1]
    g = lambda x: np.asarray(Image.fromarray(x).convert("L"))   # noqa: E731
    return round(float(structural_similarity(g(A), g(B), data_range=255)), 4), round(float(np.abs(A.astype(float) - B.astype(float)).mean()), 2)


def flat(rgba):
    a = rgba[..., 3:4] / 255.0
    return (rgba[..., :3] * a + 255 * (1 - a)).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("svg"); ap.add_argument("photo"); ap.add_argument("out")
    ap.add_argument("--k", type=int, default=32); ap.add_argument("--res", type=int, default=1024)
    ap.add_argument("--min-area", type=int, default=12); ap.add_argument("--eps", type=float, default=1.0)
    a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    svg = Path(a.svg).read_text()
    svg = svg[:svg.rfind("</svg>") + 6] if "</svg>" in svg else svg + "\n</svg>"
    head, groups = split_groups(svg)
    R = a.res
    # 1. the model's scene map
    owner = np.full((R, R), -1, np.int32)
    for i, (gid, text) in enumerate(groups):
        al = render(head + text + "</svg>", R)[..., 3]
        owner[al > 127] = i
    # 2. the photo's regions
    photo, box = padded(a.photo, R)
    sm = cv2.medianBlur(photo, 5)
    km = MiniBatchKMeans(a.k, random_state=0, batch_size=4096, n_init=3).fit(sm.reshape(-1, 3)[::7].astype(np.float32))
    lab = km.predict(sm.reshape(-1, 3).astype(np.float32)).reshape(R, R)
    lab = ndimage.median_filter(lab, 3)
    pal = np.clip(np.round(km.cluster_centers_), 0, 255).astype(int)
    gmap = np.full((R, R), -1, np.int32)
    for c in range(a.k):
        comp, n = ndimage.label(lab == c)
        if not n:
            continue
        # majority owner per region: bincount over (region, owner + 1)
        o = owner[comp > 0] + 1; r = comp[comp > 0]
        tab = np.zeros((n + 1, len(groups) + 1), np.int64); np.add.at(tab, (r, o), 1)
        best = tab.argmax(1) - 1
        best[best < 0] = 0 if groups else -1   # uncovered regions go to the first group (background)
        gmap[comp > 0] = best[comp[comp > 0]]
    # 3. the hybrid SVG
    parts = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{R}" height="{R}" viewBox="0 0 {R} {R}">']   # pixel coordinates
    for i, (gid, _) in enumerate(groups):
        ps = []
        for c in range(a.k):
            m = (gmap == i) & (lab == c)
            if m.sum() < a.min_area:
                continue
            d = path_d(m, a.eps)
            if d:
                hx = f"#{pal[c][0]:02x}{pal[c][1]:02x}{pal[c][2]:02x}"
                ps.append(f'<path fill="{hx}" stroke="{hx}" d="{d}"/>')
        parts.append(f'<g id="{gid}" fill-rule="evenodd" stroke-width="1" stroke-linejoin="round">' + "".join(ps) + "</g>")
    hyb = "\n".join(parts) + "\n</svg>"
    (out / "hybrid.svg").write_text(hyb)
    model_img, hyb_img = flat(render(svg, R)), flat(render(hyb, R))
    s_model, s_hyb = score(photo, model_img, box), score(photo, hyb_img, box)
    # group map picture
    rng = np.random.default_rng(1); cols = rng.integers(40, 230, (len(groups) + 1, 3))
    gm = cols[np.where(gmap < 0, len(groups), gmap)].astype(np.uint8)
    gp = Image.fromarray(gm); dr = ImageDraw.Draw(gp)
    for i, (gid, _) in enumerate(groups):
        ys, xs = np.nonzero(gmap == i)
        if len(ys):
            dr.text((int(np.median(xs)), int(np.median(ys))), gid, fill=(0, 0, 0))
    gp.save(out / "groups.png")
    W = 512; sheet = Image.new("RGB", (W * 4, W), "white")
    for j, im in enumerate([photo, model_img, hyb_img, gm]):
        sheet.paste(Image.fromarray(np.asarray(im, np.uint8)).resize((W, W)), (W * j, 0))
    sheet.save(out / "compare.png")
    res = {"groups": [g for g, _ in groups], "model": {"ssim": s_model[0], "mae": s_model[1], "bytes": len(svg)},
           "hybrid": {"ssim": s_hyb[0], "mae": s_hyb[1], "bytes": len(hyb)}, "k": a.k}
    (out / "scores.json").write_text(json.dumps(res, indent=1))
    print(json.dumps(res))


if __name__ == "__main__":
    main()
