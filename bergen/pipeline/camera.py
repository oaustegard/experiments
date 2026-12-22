"""Pinhole camera with one radial term, plus a small z-buffer rasteriser over the building and terrain meshes."""
import pickle
import numpy as np
from numba import njit, prange
from scipy.optimize import least_squares
import grid
from common import *

def rot(yaw, pitch, roll):
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    f = np.array([sy * cp, cy * cp, sp]); r = np.array([cy, -sy, 0.0]); u = np.cross(r, f)
    return np.array([r * cr + u * sr, u * cr - r * sr, f])
def project(p, X, W, H):
    """p = x, y, z, yaw, pitch, roll, f (in widths), k1. Returns pixel coordinates and depth."""
    q = (X - p[:3]) @ rot(*p[3:6]).T; d = q[:, 2]; x = q[:, 0] / d; y = q[:, 1] / d; r2 = x * x + y * y; k = 1 + p[7] * np.minimum(r2, 1.2)
    return np.column_stack([W / 2 + p[6] * W * x * k, H / 2 - p[6] * W * y * k]), d
@njit(cache=True)
def raster(P, D, F, ids, W, H, near=130.0):
    zb = np.full((H, W), 1e9, np.float32); ib = np.full((H, W), -1, np.int32)
    for t in range(len(F)):
        a, b, c = F[t]
        if D[a] < near or D[b] < near or D[c] < near: continue
        x0, y0 = P[a]; x1, y1 = P[b]; x2, y2 = P[c]
        ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        if abs(ar) < 1e-9: continue
        xa = max(0, int(np.floor(min(x0, x1, x2)))); xb = min(W - 1, int(np.ceil(max(x0, x1, x2))))
        ya = max(0, int(np.floor(min(y0, y1, y2)))); yb = min(H - 1, int(np.ceil(max(y0, y1, y2))))
        if xa > xb or ya > yb or (xb - xa) > W: continue
        ia, ib_, ic = 1 / D[a], 1 / D[b], 1 / D[c]
        for y in range(ya, yb + 1):
            for x in range(xa, xb + 1):
                w1 = ((x + .5 - x0) * (y2 - y0) - (x2 - x0) * (y + .5 - y0)) / ar
                w2 = ((x1 - x0) * (y + .5 - y0) - (x + .5 - x0) * (y1 - y0)) / ar
                w0 = 1 - w1 - w2
                if w0 < 0 or w1 < 0 or w2 < 0: continue
                z = 1 / (w0 * ia + w1 * ib_ + w2 * ic)
                if z < zb[y, x]: zb[y, x] = z; ib[y, x] = ids[t]
    return zb, ib
def scene():
    """Concatenated mesh. ids: building index * 2 (roof) or * 2 + 1 (wall); -2 for terrain."""
    B = pickle.load(open(WORK / "buildings.pkl", "rb")); V, F, I = [], [], []; n = 0
    for i, b in enumerate(B):
        V.append(b["v"]); F.append(b["f"] + n); I.append(np.full(len(b["f"]), i * 2)); n += len(b["v"])
        w = b["walls"]; k = len(w); zb = np.full(k, b["zmin"] - 1)
        q = np.concatenate([np.column_stack([w[:, 0], w[:, 1], zb]), np.column_stack([w[:, 2], w[:, 3], zb]), np.column_stack([w[:, 2], w[:, 3], w[:, 5]]), np.column_stack([w[:, 0], w[:, 1], w[:, 4]])])
        j = np.arange(k); V.append(q); F.append(np.vstack([np.column_stack([j, j + k, j + 2 * k]), np.column_stack([j, j + 2 * k, j + 3 * k])]) + n); I.append(np.full(2 * k, i * 2 + 1)); n += 4 * k
    T = np.load(WORK / "terrain.npz"); V.append(T["v"]); F.append(T["f"].astype(int) + n); I.append(np.full(len(T["f"]), -2))
    return B, np.vstack(V).astype("f8"), np.vstack(F).astype("i8"), np.concatenate(I).astype("i4")
