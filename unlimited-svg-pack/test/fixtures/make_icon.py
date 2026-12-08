"""Draw test/fixtures/icon.png: a small flat synthetic icon (filled shapes, one stroked path, one word of text).

    /home/user/venvs/usvg/bin/python test/fixtures/make_icon.py

Deterministic: same pixels every run. 400 x 300, RGB, white background. Drawn at 2x and reduced with LANCZOS
so the edges are antialiased like a rendered SVG.
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H, K = 400, 300, 2
img = Image.new("RGB", (W * K, H * K), (255, 255, 255))
d = ImageDraw.Draw(img)


def s(*v):
    return [int(round(x * K)) for x in v]


# filled shapes
d.rectangle(s(30, 40, 150, 130), fill=(230, 80, 60))                      # red rectangle
d.ellipse(s(180, 30, 280, 130), fill=(40, 120, 220))                      # blue circle
d.polygon([tuple(s(310, 130)), tuple(s(355, 40)), tuple(s(385, 130))], fill=(250, 190, 40))  # yellow triangle
# one stroked path (open polyline with round joins, no fill)
pts = [(30, 220), (90, 160), (150, 220), (210, 160), (270, 220)]
d.line([tuple(s(*p)) for p in pts], fill=(30, 30, 30), width=int(8 * K), joint="curve")
for p in (pts[0], pts[-1]):
    r = 4
    d.ellipse(s(p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=(30, 30, 30))
# a short word
font = ImageFont.load_default(size=int(46 * K))
d.text(tuple(s(290, 195)), "SVG", fill=(20, 140, 80), font=font)
d.rectangle(s(30, 255, 370, 262), fill=(20, 140, 80))                      # underline bar

out = Path(__file__).resolve().parent / "icon.png"
img.resize((W, H), Image.Resampling.LANCZOS).save(out)
print(out, Image.open(out).size)
