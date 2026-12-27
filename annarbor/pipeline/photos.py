"""The city's aerial photographs, and where a building appears in them.

  python3 photos.py fetch YEAR ... [I,J ...]    raw/photo/YEAR/C_R.jpg, squares of 260 m of each year's picture that hold buildings, at 6.35 cm a pixel

The city of Ann Arbor serves a picture of every flight since 2006 (a2maps.a2gov.org, CachedAerials). They are laid flat with a model of the bare ground, so anything
that stands up leans away from the point below the aircraft: a roof lies beside its house, and the walls on the side of the aircraft are in view. lean.py
measures that lean and walls.py reads the colours of the walls from it. The pictures stay here; only colours go into the page."""
import json, pickle, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import cv2, numpy as np, shapely
from pyproj import Transformer
from common import *
YEARS = ("2015Color", "2018Color", "2020Color", "2023Color", "2024Color", "2025Color", "2026Color")
URL = "https://a2maps.a2gov.org/a2arcgis/rest/services/CachedAerials/{}/MapServer/export?"
RES, N = 0.20833375000066668, 4096          # feet to a pixel of the finest level that the server keeps, and pixels along a square
S = RES * N; O = (13274000., 260000.)       # EPSG:2253, Michigan South in feet
T = Transformer.from_crs(EPSG, 2253, always_xy=True)
PHOTO = RAW / "photo"
def feet(p): x, y = T.transform(np.asarray(p)[..., 0] + ORIGIN[0], np.asarray(p)[..., 1] + ORIGIN[1]); return np.stack([x, y], -1)
def buildings(cells=None):
    """What shapes.py traced: number, tags, outline of the walls, and the parts with their roofs, None where it is not made of simple roofs or the survey shows no building."""
    out = []
    for p in sorted((WORK / "shapes").glob("*.pkl")):
        if cells and tuple(map(int, p.stem.split("_"))) not in cells: continue
        out += [dict(id=k, tags=t, poly=g, T=T, cell=p.stem) for k, (t, g, T) in pickle.load(open(p, "rb")).items()]; q = WORK / "levels" / p.name; cut = pickle.load(open(q, "rb")) if q.exists() else {}
        for b in out:       # levels.py found the outline of these again, in pieces
            if b["cell"] == p.stem and b["id"] in cut: g = shapely.union_all([c.buffer(.05, join_style="mitre") for c in cut[b["id"]]]); b.update(cut=cut[b["id"]], poly=max(getattr(g, "geoms", [g]), key=lambda c: c.area))
    return out
def squares(B, pad=12.):
    q = set()
    for b in B: x0, y0, x1, y1 = b["poly"].bounds; f = (feet([(x0 - pad, y0 - pad), (x1 + pad, y0 - pad), (x0 - pad, y1 + pad), (x1 + pad, y1 + pad)]) - O) / S; lo, hi = np.floor(f.min(0)).astype(int), np.floor(f.max(0)).astype(int); q |= {(c, r) for c in range(lo[0], hi[0] + 1) for r in range(lo[1], hi[1] + 1)}
    return sorted(q)
def fetch(year, K, jobs=4):
    d = PHOTO / year; d.mkdir(parents=True, exist_ok=True); t0 = time.time(); got = 0
    def one(k):
        p = d / f"{k[0]}_{k[1]}.jpg"
        if p.exists(): return 0
        x, y = O[0] + k[0] * S, O[1] + k[1] * S; u = URL.format(year) + urllib.parse.urlencode(dict(bbox=f"{x},{y},{x + S},{y + S}", bboxSR=2253, imageSR=2253, size=f"{N},{N}", format="jpg", f="image", dpi=96))
        for n in range(6):
            try: a = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=120).read()
            except OSError: a = b""
            if a[:2] == b"\xff\xd8": q = p.with_suffix(".part"); q.write_bytes(a); q.rename(p); return len(a)
            time.sleep(2 * 2 ** n)
        return None
    with ThreadPoolExecutor(jobs) as ex:
        bad = []
        for n, (k, v) in enumerate(zip(K, ex.map(one, K))):
            if v is None: bad.append(k)
            else: got += v
            if n % 200 == 199: print(year, n + 1, "of", len(K), f"{got / 1e9:.1f} GB {time.time() - t0:.0f}s", flush=True)
    print(year, len(K), "squares", f"{got / 1e9:.2f} GB {time.time() - t0:.0f}s, failed {bad}", flush=True)
@lru_cache(int(os.environ.get("SQUARES", 28)))
def square(year, c, r):
    p = PHOTO / year / f"{c}_{r}.jpg"
    if not p.exists(): return None
    return cv2.imread(str(p))[..., ::-1]
class Patch:
    """A piece of a year's picture around a place, with the way from local metres to its pixels."""
    def __init__(s, year, box):
        c = np.array([(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]); f0 = feet(c); J = np.column_stack([(feet(c + e) - feet(c - e)) / 20 for e in (np.array([10., 0]), np.array([0, 10.]))])
        q = feet([(box[0], box[1]), (box[2], box[1]), (box[0], box[3]), (box[2], box[3])]); a = np.floor((q.min(0) - O) / RES).astype(int) - 2; b = np.ceil((q.max(0) - O) / RES).astype(int) + 2; s.a = np.zeros((b[1] - a[1], b[0] - a[0], 3), "u1"); s.ok = True
        for u in range(a[0] // N, (b[0] - 1) // N + 1):
            for v in range(a[1] // N, (b[1] - 1) // N + 1):
                g = square(year, u, v)
                if g is None: s.ok = False; continue
                x0, x1, y0, y1 = max(a[0], u * N), min(b[0], u * N + N), max(a[1], v * N), min(b[1], v * N + N); s.a[b[1] - y1:b[1] - y0, x0 - a[0]:x1 - a[0]] = g[(v + 1) * N - y1:(v + 1) * N - y0, x0 - u * N:x1 - u * N]
        # pixel = M (p - c) + t; row 0 is the northern edge
        s.M = np.array([[1, 0], [0, -1]]) @ J / RES; s.t = np.array([(f0[0] - O[0]) / RES - a[0] - .5, b[1] - (f0[1] - O[1]) / RES - .5]); s.c = c
        if s.a.size and (s.a.max(2) == 0).mean() > .3: s.ok = False
    def px(s, p): return (np.asarray(p, float) - s.c) @ s.M.T + s.t
    def read(s, p, src=None):
        """Colours at places given in local metres, between pixels in a straight line."""
        q = s.px(p).astype("f4"); f = q.reshape(-1, 2); n = len(f); w = 4096
        if not n: return np.zeros((*q.shape[:-1], 3), "u1")
        g = np.pad(f, ((0, -n % w), (0, 0)), "edge").reshape(-1, w, 2)       # OpenCV takes no side longer than 32767
        r = cv2.remap(s.a if src is None else src, g[..., 0].copy(), g[..., 1].copy(), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); return r.reshape(g.shape[0] * w, -1)[:n].reshape(*q.shape[:-1], -1)
if __name__ == "__main__":
    a = sys.argv[2:]; cells = {tuple(map(int, q.split(","))) for q in a if "," in q}; K = squares(buildings(cells)); print(len(K), "squares", flush=True)
    for y in [q for q in a if "," not in q] or YEARS: fetch(y, K)
