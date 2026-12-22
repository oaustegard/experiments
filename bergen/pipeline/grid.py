"""Mosaic the downloaded tiles into one array per product. Row 0 is north; cell centres at +half a pixel."""
import re, sys
import numpy as np
from scipy import ndimage as ni
from common import *

SPEC = {"dom025": (CORE, .25), "dtm05": (CORE, .5), "dom1": (MID, 1), "dtm1": (MID, 1), "bathy2": (MID, 2), "dtm20": (FAR, 20)}
if AREA == "flatoy": SPEC = {k: v for k, v in SPEC.items() if k != "bathy2"} | {"domx025": (APPROACH, .25), "domm025": (MARINA, .25), "domh025": (HILL, .25), "dtmt05": (TOP, .5)}

class Grid:
    def __init__(s, a, box, res):
        s.a, s.box, s.res = a, box, res
    def rc(s, x, y):
        return (s.box[3] - np.asarray(y, float)) / s.res - .5, (np.asarray(x, float) - s.box[0]) / s.res - .5
    def at(s, x, y, order=1):
        r, c = s.rc(x, y)
        return ni.map_coordinates(s.a, [np.atleast_1d(r), np.atleast_1d(c)], order=order, mode="nearest")
    def window(s, x0, y0, x1, y1):
        """Array and its own box for a sub-window snapped to the grid."""
        c0 = max(0, int(np.floor((x0 - s.box[0]) / s.res))); c1 = min(s.a.shape[1], int(np.ceil((x1 - s.box[0]) / s.res)))
        r0 = max(0, int(np.floor((s.box[3] - y1) / s.res))); r1 = min(s.a.shape[0], int(np.ceil((s.box[3] - y0) / s.res)))
        return s.a[r0:r1, c0:c1], (s.box[0] + c0 * s.res, s.box[3] - r1 * s.res, s.box[0] + c1 * s.res, s.box[3] - r0 * s.res)

def load(name):
    box, res = SPEC[name]
    p = WORK / f"{name}.npy"
    if not p.exists():
        H, W = round((box[3] - box[1]) / res), round((box[2] - box[0]) / res)
        a = np.full((H, W), np.nan, "f4")
        if name == "domm025" and not any(RAW.glob("domm025_*.npy")):       # the server was down: enlarge the 1 m model, which still shows most boats
            import cv2; print("domm025 not downloaded, using dom1"); a = cv2.resize(np.array(load("dom1").window(*box)[0]), (W, H), interpolation=cv2.INTER_CUBIC)
        for f in RAW.glob(f"{name}_*.npy"):
            x, y = map(int, re.match(rf"{name}_(-?\d+)_(-?\d+)", f.stem).groups())
            t = np.load(f); c = round((x - box[0]) / res); r1 = H - round((y - box[1]) / res)
            a[r1 - t.shape[0]:r1, c:c + t.shape[1]] = t
        np.save(p, a)
    return Grid(np.load(p, mmap_mode="r"), box, res)

if __name__ == "__main__":
    for n in SPEC:
        g = load(n); a = np.asarray(g.a)
        print(n, a.shape, "nan %.3f" % np.isnan(a).mean(), "min %.1f max %.1f" % (np.nanmin(a), np.nanmax(a)))
