"""Primitive cases for the browser port of Pleias-OCR: what OpenCV, NumPy, Pillow and Python's own string functions
return, for check_img.mjs and check_text.mjs. Same file format as a page (fx.mjs, loadPrim). The resize cases are
the older vectors in prim/vec (loadVec).

Runs inside the jail beside ref.py, after its `record` (the string pairs come from recorded lines):

    python3 fxrun/prims.py --work fxrun --onnx onnx         -> fxrun/fx/prim/
"""
import argparse
import difflib
import html
import json
import random
import sys
import unicodedata
import zlib
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

import ref                                      # asserts the pinned versions

ap = argparse.ArgumentParser()
ap.add_argument("--work", type=Path, required=True)
ap.add_argument("--onnx", type=Path, required=True)
a = ap.parse_args()
s = ref.Store(a.work / "fx" / "prim")
rng = np.random.default_rng(11)
page = cv2.imread(str(a.work / "in" / "07.png"), cv2.IMREAD_GRAYSCALE)      # rules, sharp print
scan = cv2.imread(str(a.work / "in" / "05.png"), cv2.IMREAD_GRAYSCALE)      # paper texture
s.arr("src.page", page)
s.arr("src.scan", scan)
SRC = {"src.page": page, "src.scan": scan}

# ink values: 1 - v / 255 in float32
s.arr("ink.lut", (1.0 - np.arange(256, dtype=np.uint8).astype(np.float32) / 255.0))

# perspective transforms and their inverses; crops with both borders
P, D, M, I, wc = [], [], [], [], []
for t in range(240):
    name = ("src.page", "src.scan")[t % 2]
    im = SRC[name]
    h, w = float(rng.uniform(8, 90)), float(rng.uniform(12, 900))
    x, y = float(rng.uniform(-30, im.shape[1] - 20)), float(rng.uniform(-10, im.shape[0] - 5))
    k = float(rng.uniform(-.2, .2)) if t % 3 else 0.0
    q = np.array([[x, y], [x + w, y + k * w], [x + w - k * h, y + k * w + h], [x - k * h, y + h]], np.float32)
    if t % 12 == 5:
        q = q[[3, 0, 1, 2]]                     # a quarter turn, as for vertical lines
    border = "replicate" if t % 4 < 2 else 255
    if border == 255:                           # math1d.line_crop: h + 8 rows, corners on pixel centres
        dw, dh = max(8, int(round(w))) + 8, max(8, int(round(h))) + 8
        d = np.array([[0, 0], [dw - 1, 0], [dw - 1, dh - 1], [0, dh - 1]], np.float32)
    else:                                       # rec.crop_rec_line and det._crop_box_32
        dh = 64 if t % 8 < 4 else 32
        dw = max(4, int(round(w * dh / h)))
        d = np.array([[0, 0], [dw, 0], [dw, dh], [0, dh]], np.float32)
    m = cv2.getPerspectiveTransform(q, d)
    P.append(q); D.append(d); M.append(m.reshape(-1)); I.append(cv2.invert(m)[1].reshape(-1))
    if t < 120:
        area = border == "replicate" and h > dh
        o = (cv2.warpPerspective(im, m, (dw, dh), borderValue=255) if border == 255 else
             cv2.warpPerspective(im, m, (dw, dh), flags=cv2.INTER_AREA if area else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE))
        s.arr(f"warp{len(wc)}.out", o)
        wc.append({"src": name, "case": t, "dw": dw, "dh": dh, "border": border})
s.arr("persp.src", np.array(P)); s.arr("persp.dst", np.array(D)); s.arr("persp.M", np.array(M)); s.arr("persp.inv", np.array(I))
s.json("warp.cases", wc)                        # M is row `case` of persp.M

# threshold and rule detection
ac, oc = [], []
for name, im in SRC.items():
    for C in (12, 15):
        b = cv2.adaptiveThreshold(im, 1, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 31, C)
        s.arr(f"adapt{len(ac)}.out", b, "bits")
        for L in ((25, 36, 50, 61, 121, 160) if C == 15 else (60, 75, 122)):
            for vertical in (False, True):
                o = cv2.morphologyEx(b, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, L) if vertical else (L, 1)))
                s.arr(f"open{len(oc)}.out", o, "bits")
                oc.append({"src": f"adapt{len(ac)}.out", "L": L, "vertical": vertical})
        ac.append({"src": name, "C": C})
# random runs that touch the borders, for both parities of L
for k in range(4):
    m = np.repeat((rng.random((83, 40 + k)) < .6).astype(np.uint8), 5, axis=1)
    m[:, :7] = 1
    for vertical in (False, True):
        v = np.ascontiguousarray(m.T) if vertical else m
        src = f"open.noise{k}{'v' if vertical else 'h'}"
        s.arr(src, v, "bits")
        for L in (6, 9, 14, 21):
            o = cv2.morphologyEx(v, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, L) if vertical else (L, 1)))
            s.arr(f"open{len(oc)}.out", o, "bits")
            oc.append({"src": src, "L": L, "vertical": vertical})
s.json("adapt.cases", ac)
s.json("open.cases", oc)

# morphology and components on noise
ell, box = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)), cv2.getStructuringElement(cv2.MORPH_RECT, (3, 5))
mc = []
for h, w, p in ((97, 131, .002), (128, 96, .01), (201, 160, .05), (64, 333, .15), (150, 151, .3), (77, 90, .5), (1, 40, .4), (40, 1, .4), (301, 407, .18), (256, 192, .7)):
    m = (rng.random((h, w)) < p).astype(np.uint8)
    n = len(mc)
    s.arr(f"mask{n}.in", m, "bits")
    s.arr(f"mask{n}.close", cv2.morphologyEx(m, cv2.MORPH_CLOSE, ell), "bits")
    s.arr(f"mask{n}.dilate", cv2.dilate(m, box), "bits")
    c, lab, st, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    s.arr(f"mask{n}.lab", lab); s.arr(f"mask{n}.stats", st)
    mc.append({"w": w, "h": h, "n": c})
s.json("mask.cases", mc)

# PIL polygons shaped like hw_crop.crop_line's: a band around a wavy baseline
pc = []
for t in range(60):
    w, h = int(rng.integers(60, 1500)), int(rng.integers(20, 160))
    up = float(rng.uniform(4, h / 2.2))
    xx = np.linspace(rng.uniform(-3, 4), w + rng.uniform(-4, 3), 24)
    yy = h / 2 + np.cumsum(rng.normal(0, .8, 24))
    poly = [(x, y - up) for x, y in zip(xx, yy)] + [(x, y + up * .92) for x, y in zip(xx[::-1], yy[::-1])]
    mk = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mk).polygon(poly, fill=255)
    s.arr(f"poly{t}.points", np.array(poly, np.float64)); s.arr(f"poly{t}.mask", (np.asarray(mk) > 0).astype(np.uint8), "bits")
    pc.append({"w": w, "h": h})
s.json("poly.cases", pc)

# percentiles (NumPy's linear rule) and medians, on bytes and on float32
qs = [.5, 2, 5, 50, 80, 90, 95, 98]
qc = []
for t in range(40):
    n = int(rng.integers(1, 4000))
    v = rng.integers(0, 256, n).astype(np.uint8) if t % 2 else np.clip(rng.normal(200, 30, n), 0, 255).astype(np.uint8)
    f = rng.random(n).astype(np.float32) if t % 4 < 2 else (1.0 - v.astype(np.float32) / 255.0)
    s.arr(f"pct{t}.u8", v); s.arr(f"pct{t}.f32", f)
    qc.append({"u8": [float(np.percentile(v, q)) for q in qs], "f32": [float(np.percentile(f, q)) for q in qs],
               "f32_dtype": str(np.percentile(f, 50).dtype), "median_u8": float(np.median(v)), "median_f32": float(np.median(f))})
s.json("pct.q", qs)
s.json("pct.cases", qc)

# ---------------------------------------------------------------- text
vocabs = json.loads((a.onnx / "vocabs.json").read_text())
toks = [t for v in vocabs.values() for t in v] + json.loads((a.onnx / "math1d_v2_vocab.json").read_text())["itos"]
fold = lambda x: "".join(c for c in unicodedata.normalize("NFKD", x.lower()) if not unicodedata.combining(c))  # noqa: E731, math1d._fold_ascii
chars = {c for t in toks for c in t} | {chr(c) for c in range(0x3000) if chr(c).isspace()} | set(map(chr, range(0x180))) | {"\ufeff", "\u200b", "\u180e"}
new = chars
while new:                                      # closed under lower, upper and NFKD
    new = {d for c in new for d in c.lower() + c.upper() + unicodedata.normalize("NFKD", c) + unicodedata.normalize("NFKD", c.lower())} - chars
    chars |= new
s.json("text.unicode", unicodedata.unidata_version)
s.json("text.char_cols", ["char", "isspace", "isalpha", "isdigit", "isupper", "isalnum", "combining", "lower", "fold"])
s.json("text.chars", [[c, int(c.isspace()), int(c.isalpha()), int(c.isdigit()), int(c.isupper()), int(c.isalnum()), unicodedata.combining(c), c.lower(), fold(c)]
                      for c in sorted(chars)])

lines = []
for d in sorted((a.work / "fx").iterdir()):
    if d.is_dir() and d.name != "prim":
        m = json.loads((d / "meta.json").read_text())
        for l in m.get("math.lines_after", []):
            lines += [l["text"]] + ([l["fl_draft"]] if l.get("fl_draft") else [])
r = random.Random(7)
alphabet = sorted({c for l in lines for c in l})


def mutate(x):
    x = list(x)
    for _ in range(r.randint(0, max(1, len(x) // 4))):
        i, op = r.randint(0, len(x)), r.random()
        if op < .35 and i < len(x):
            del x[i]
        elif op < .7:
            x.insert(i, r.choice(alphabet))
        elif i < len(x):
            x[i:i + 1] = x[i:i + 3][::-1]
    return "".join(x)


pairs = [("", ""), ("", "abc"), ("abc", ""), ("abab", "baba")]
while len(pairs) < 500:
    k = len(pairs) % 5
    if k == 0:                                  # few letters: many equal-length matches, so the tie rules show
        pairs.append(tuple("".join(r.choice("ab c") for _ in range(r.randint(0, 40))) for _ in range(2)))
    elif k == 1:
        pairs.append((r.choice(lines)[:200], r.choice(lines)[:200]))
    else:
        x = r.choice(lines)[:300]
        pairs.append((fold(x), fold(mutate(x))) if k == 2 else (x, mutate(x)))


def lev(x, y):
    p = list(range(len(y) + 1))
    for i, c in enumerate(x, 1):
        q = [i]
        for j, d in enumerate(y, 1):
            q.append(min(p[j] + 1, q[-1] + 1, p[j - 1] + (c != d)))
        p = q
    return p[-1]


out = []
for x, y in pairs:
    sm = difflib.SequenceMatcher(None, x, y, autojunk=False)
    out.append({"a": x, "b": y, "ratio": sm.ratio(), "opcodes": sm.get_opcodes(), "lev": lev(x, y)})
s.json("text.pairs", out)

ws = ["", " ", "\t\n", "\x1c\x1d\x1e\x1f", "\x85", "\u00a0", "\u3000", "\ufeff", "\u200b", "\u2028"]
strs = ws + [w + "a b" + w for w in ws] + ["a" + w + "b" + w + w + "c" for w in ws] + ["&<>\"'", "a&amp;b", "<td>\"x\"</td>", "²", "٣", "ABC", "AbC", "ABC1", "123", "ǅ", "ß", "İ", "é", "e\u0301",
        "中文", "𝔸𝐱", "\\alpha", "ÀÉ", "A B"] + r.sample(sorted(set(lines)), min(300, len(set(lines))))
s.json("text.str_cols", ["s", "strip", "split", "lower", "isalpha", "isupper", "isdigit", "escape", "crc32", "fold"])
s.json("text.strs", [[x, x.strip(), x.split(), x.lower(), x.isalpha(), x.isupper(), x.isdigit(), html.escape(x), zlib.crc32(x.encode()), fold(x)] for x in strs])
s.close()
print(f"prim: {len(s.index)} arrays, {s.off / 1e6:.1f} MB, {len(P)} transforms, {len(wc)} warps, {len(oc)} openings, {len(mc)} masks, {len(pc)} polygons, "
      f"{len(chars)} characters, {len(pairs)} pairs, {len(strs)} strings, Unicode {unicodedata.unidata_version}, Python {sys.version.split()[0]}")
