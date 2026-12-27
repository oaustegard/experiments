"""Which 1 km blocks are built: those that the outline in area.py covers.
Block (i, j) covers x 1000 i to 1000 i + 1000 and y 1000 j to 1000 j + 1000 in the local frame.

  python3 region.py       prints the blocks, and which of them the saved rides pass through"""
import numpy as np, shapely
from pyproj import Transformer
from shapely.geometry import LineString, Polygon, box
from common import *

_T = Transformer.from_crs(4326, EPSG, always_xy=True)
def proj(lon, lat): x, y = _T.transform(lon, lat); return np.asarray(x) - ORIGIN[0], np.asarray(y) - ORIGIN[1]
def unproj(x, y): return _T.transform(np.asarray(x) + ORIGIN[0], np.asarray(y) + ORIGIN[1], direction="INVERSE")
OUTLINE, WIDE = area.OUTLINE, area.WIDE       # WIDE is the coarse land around everything
def outline(): return Polygon(np.column_stack(proj(*zip(*OUTLINE))))
def bounds(): x0, y0, x1, y1 = outline().bounds; return tuple(int(v) for v in (np.floor(x0 / C) * C, np.floor(y0 / C) * C, np.ceil(x1 / C) * C, np.ceil(y1 / C) * C))
def home():
    """The ground of area.home (Maryland and the District; the city of Ann Arbor): the blocks have to touch it."""
    p = RAW / "home.wkb"; return shapely.from_wkb(p.read_bytes()) if p.exists() else None
def rides():
    """Every ride added with rides.py, in the local frame."""
    if not area.RIDES: return {}
    import rides as R
    return {n: np.column_stack(proj(a[:, 1], a[:, 0])) for n, a in R.every().items()}
def candidates():
    o = outline(); h = home(); on = shapely.union_all([LineString(r).buffer(250) for r in rides().values()] or [Polygon()]); x0, y0, x1, y1 = [int(v // C) for v in o.union(on).bounds]; out = []
    for i in range(x0, x1 + 1):
        for j in range(y0, y1 + 1):
            b = box(i * C, j * C, i * C + C, j * C + C)
            if (o.intersection(b).area > .3 * C * C or on.intersects(b)) and (h is None or h.intersection(b).area > 2e4): out.append((i, j))
    # the blocks the rides pass through come first, then the others by distance from a ride
    d = {k: on.distance(box(k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C)) for k in out}; return sorted(out, key=lambda k: (d[k], k))
if __name__ == "__main__":
    c = candidates(); r = shapely.union_all([LineString(r).buffer(250) for r in rides().values()] or [Polygon()]); print(len(c), "blocks,", sum(r.intersects(box(i * C, j * C, i * C + C, j * C + C)) for i, j in c), "on a saved ride; bounds", bounds())
    I, J = [k[0] for k in c], [k[1] for k in c]; s = set(c); on = {k for k in c if r.intersects(box(k[0] * C, k[1] * C, k[0] * C + C, k[1] * C + C))}
    for j in range(max(J), min(J) - 1, -1): print("%4d " % j + "".join("#" if (i, j) in on else "+" if (i, j) in s else "." for i in range(min(I), max(I) + 1)))
