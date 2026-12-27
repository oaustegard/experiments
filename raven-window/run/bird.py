"""The raven: its outline, its parts, and which way its feathers run. Units: the window is 1000 wide, y points down."""
import numpy as np
from scipy.interpolate import CubicSpline
from shapely.geometry import Polygon
from shapely.ops import unary_union

def curve(P, step=3.0):
    """A closed line through the points P, smooth except at points marked with a third entry (corners)."""
    n = len(P); C = [i for i, p in enumerate(P) if len(p) > 2] or [0]; out = []
    for a, b in zip(C, C[1:] + [C[0] + n]):
        q = np.array([P[i % n][:2] for i in range(a, b + 1)], float); t = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T) ** .5)]
        s = np.linspace(0, t[-1], max(2, int(np.hypot(*np.diff(q, axis=0).T).sum() / step))); out.append((CubicSpline(t, q, bc_type="natural")(s) if len(q) > 2 else q[0] + (q[1] - q[0]) * (s / t[-1])[:, None])[:-1])
    return Polygon(np.vstack(out)).buffer(0)

def feather(root, tip, w, blunt=.80):
    """One long feather, from root to tip, w wide."""
    r, t = np.array(root, float), np.array(tip, float); d = t - r; L = np.hypot(*d); d /= L; n = np.array([-d[1], d[0]]); u = np.linspace(0, 1, 40)
    h = w / 2 * np.minimum(1, .55 + u * 1.1) * np.sqrt(np.clip(1 - np.clip((u - blunt) / (1 - blunt), 0, 1) ** 2.4, 0, 1)); m = r + d * (u * L)[:, None]
    return Polygon(np.vstack([m + n * h[:, None], (m - n * h[:, None])[::-1]])).buffer(0)

X = 500
PRIM = [((222, 470), (92, 800)), ((226, 490), (84, 930)), ((232, 510), (102, 1052)), ((240, 530), (142, 1156)), ((250, 550), (198, 1234)), ((262, 570), (262, 1284))]
SEC = [((285, 580), (316, 1218)), ((310, 590), (356, 1160)), ((335, 600), (390, 1092))]
TAIL = [((500 + 8 * k, 1010), (500 + 50 * k, 1596 - 17 * abs(k) ** 1.6)) for k in (-3.5, -2.5, -1.5, -.5, .5, 1.5, 2.5, 3.5)]
flip = lambda p: (2 * X - p[0], p[1])

def parts():
    arm = curve([(462, 474), (408, 446), (346, 402), (282, 372), (226, 376), (182, 416), (152, 484), (134, 572), (126, 660, 1), (230, 850), (330, 950), (396, 960, 1), (430, 760)])
    wing = unary_union([arm] + [feather(r, t, w) for (r, t), w in zip(PRIM + SEC, [44, 47, 50, 53, 56, 58, 56, 54, 50])]).buffer(1).buffer(-1)
    mirror = Polygon([flip(p) for p in wing.exterior.coords]).buffer(0)
    body = curve([(452, 420), (424, 520), (406, 640), (408, 770), (430, 900), (456, 1010), (478, 1080), (522, 1080), (544, 1010), (570, 900), (592, 770), (594, 640), (576, 520), (552, 420), (505, 392)])
    tail = unary_union([feather(r, t, 52, .86) for r, t in TAIL] + [Polygon([(462, 980), (538, 980), (572, 1180), (428, 1180)])]).buffer(1).buffer(-1)
    # the head in profile, facing left: flat crown, long straight bill, shaggy throat
    head = curve([(562, 440), (572, 384), (566, 330), (541, 287), (500, 263), (456, 256), (420, 262), (392, 277, 1), (372, 318), (380, 352, 1), (398, 368), (392, 398, 1), (416, 400), (406, 434, 1), (432, 432), (424, 470, 1), (456, 462), (500, 486)])
    bill = curve([(404, 268, 1), (360, 262), (312, 272), (270, 293), (238, 324, 1), (290, 317), (340, 319), (376, 324, 1), (330, 332), (276, 340, 1), (320, 352), (360, 357), (388, 352, 1)])
    return dict(left=wing, right=mirror, body=body, tail=tail, head=head, bill=bill)

EYE = (436, 300, 14)
AXES = [(r, t) for r, t in PRIM + SEC] + [(flip(r), flip(t)) for r, t in PRIM + SEC] + TAIL + [((500, 520), (500, 700)), ((440, 560), (430, 800)), ((560, 560), (570, 800)), ((500, 800), (500, 1000)), ((400, 300), (520, 290)), ((470, 330), (500, 460)), ((300, 400), (240, 560)), ((700, 400), (760, 560)), ((400, 460), (380, 620)), ((600, 460), (620, 620))]

def flow(x, y, near=70.0):
    """Unit vectors along the feathers at the points x, y (arrays)."""
    vx = np.zeros_like(x, float); vy = np.zeros_like(vx)
    for (ax, ay), (bx, by) in AXES:
        dx, dy = bx - ax, by - ay; L2 = dx * dx + dy * dy; u = np.clip(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1); d2 = (x - ax - u * dx) ** 2 + (y - ay - u * dy) ** 2; w = 1 / (d2 + near) ** 1.5; L = L2 ** .5; vx += w * dx / L; vy += w * dy / L
    n = np.hypot(vx, vy) + 1e-9; return vx / n, vy / n

def arch(inset, H):
    """The window: straight sides under an equilateral pointed arch, moved inward by inset."""
    r, s = 1000 - inset, 866.0; top = s - np.sqrt(r * r - (500 - 0) ** 2 + 0) if r > 500 else s
    a = np.linspace(0, np.arccos(500 / r), 80); left = np.c_[1000 - r * np.cos(a), s - r * np.sin(a)]; right = np.c_[r * np.cos(a[::-1]), s - r * np.sin(a[::-1])]
    return Polygon(np.vstack([[(inset, H - inset)], left, right, [(1000 - inset, H - inset)]])).buffer(0)

if __name__ == "__main__":
    import sys; from PIL import Image, ImageDraw
    H = 1660; im = Image.new("RGB", (1000, H), "#d8d2c0"); d = ImageDraw.Draw(im); P = parts(); d.polygon(list(arch(0, H).exterior.coords), fill="#20242e"); d.polygon(list(arch(44, H).exterior.coords), fill="#efe6c8")
    for k, c in (("tail", "#2b3a6b"), ("left", "#30508c"), ("right", "#30508c"), ("body", "#26305e"), ("head", "#1d2550"), ("bill", "#11142a")): g = P[k]; [d.polygon(list(q.exterior.coords), fill=c) for q in (g.geoms if hasattr(g, "geoms") else [g])]
    x, y, r = EYE; d.ellipse([x - r, y - r, x + r, y + r], fill="#f2b632"); d.ellipse([x - r / 2, y - r / 2, x + r / 2, y + r / 2], fill="#000")
    bird = unary_union(list(P.values())); print({k: round(v.area) for k, v in P.items()}, "bird", round(bird.area), "window", round(arch(0, H).area), "share", bird.area / arch(0, H).area, "bounds", [round(v) for v in bird.bounds])
    from shapely import contains_xy
    for yy in range(240, 1640, 34):
        for xx in range(40, 980, 34):
            if contains_xy(bird, xx, yy): u, v = flow(np.array([xx]), np.array([yy])); d.line([xx - 9 * u[0], yy - 9 * v[0], xx + 9 * u[0], yy + 9 * v[0]], fill="#9fc3d8", width=2)
    im.save(sys.argv[1])
