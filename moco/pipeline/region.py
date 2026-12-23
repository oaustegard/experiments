"""Which 1 km blocks are built: Northwest Washington and southern Montgomery County, west to White's Ferry and up to Sugarloaf Mountain.
Block (i, j) covers x 1000 i to 1000 i + 1000 and y 1000 j to 1000 j + 1000 in the local frame.

  python3 region.py       prints the blocks, and which of them the saved rides pass through"""
import numpy as np, shapely
from pyproj import Transformer
from shapely.geometry import LineString, Polygon, box
from common import *

_T = Transformer.from_crs(4326, EPSG, always_xy=True)
def proj(lon, lat): x, y = _T.transform(lon, lat); return np.asarray(x) - ORIGIN[0], np.asarray(y) - ORIGIN[1]
def unproj(x, y): return _T.transform(np.asarray(x) + ORIGIN[0], np.asarray(y) + ORIGIN[1], direction="INVERSE")
# The outline, clockwise from White's Ferry: along the north side, down the eastern edge of the county, and then round Northwest Washington to the Mall.
# The river side runs outside the county; blocks that lie wholly in Virginia are dropped below.
OUTLINE = [(-77.535, 39.150), (-77.500, 39.215), (-77.440, 39.285), (-77.370, 39.285), (-77.345, 39.225), (-77.300, 39.190), (-77.240, 39.165), (-77.160, 39.145), (-77.060, 39.130), (-76.965, 39.115), (-76.915, 39.090),
           (-76.975, 39.000), (-77.002, 38.968), (-77.004, 38.884), (-77.055, 38.884), (-77.075, 38.900), (-77.125, 38.930), (-77.180, 38.962), (-77.260, 38.972), (-77.270, 39.020), (-77.345, 39.058), (-77.465, 39.065), (-77.480, 39.110)]
WIDE = (-40000, -34000, 40000, 38000)       # the coarse land around everything
def outline(): return Polygon(np.column_stack(proj(*zip(*OUTLINE))))
def bounds(): x0, y0, x1, y1 = outline().bounds; return tuple(int(v) for v in (np.floor(x0 / C) * C, np.floor(y0 / C) * C, np.ceil(x1 / C) * C, np.ceil(y1 / C) * C))
def home():
    """Maryland and the District: the blocks have to touch them."""
    p = RAW / "home.wkb"; return shapely.from_wkb(p.read_bytes()) if p.exists() else None
def rides():
    """Every ride added with rides.py, in the local frame."""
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
