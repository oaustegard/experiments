"""A raster with its place in the local frame. Row 0 is north; the middle of a pixel is half a pixel in."""
import numpy as np
from scipy import ndimage as ni
class Grid:
    def __init__(s, a, box, res): s.a, s.box, s.res = a, box, res
    def rc(s, x, y): return (s.box[3] - np.asarray(y, float)) / s.res - .5, (np.asarray(x, float) - s.box[0]) / s.res - .5
    def at(s, x, y, order=1): r, c = s.rc(x, y); return ni.map_coordinates(s.a, [np.atleast_1d(r), np.atleast_1d(c)], order=order, mode="nearest")
    def window(s, x0, y0, x1, y1):
        """Array and its own box for a sub-window snapped to the grid."""
        c0, c1 = max(0, int(np.floor((x0 - s.box[0]) / s.res))), min(s.a.shape[1], int(np.ceil((x1 - s.box[0]) / s.res))); r0, r1 = max(0, int(np.floor((s.box[3] - y1) / s.res))), min(s.a.shape[0], int(np.ceil((s.box[3] - y0) / s.res)))
        return s.a[r0:r1, c0:c1], (s.box[0] + c0 * s.res, s.box[3] - r1 * s.res, s.box[0] + c1 * s.res, s.box[3] - r0 * s.res)
