"""A plan of built blocks, for checking by eye: python3 look.py OUT.png i,j [i,j ...]. Hill shade, ground cover, roofs by height, trees by kind, water, bridges, lamps and signals."""
import pickle, sys
import cv2, numpy as np
from common import *
import cells
def plan(i, j, s=2):
    R = pickle.load(open(WORK / "cells" / f"{i}_{j}.pkl", "rb")); n = C * s; g = cv2.resize(R["ground"], (n, n)).astype("f4"); im = np.full((n, n, 3), (150, 170, 180), "f4")
    for ch, col in ((0, (110, 170, 120)), (1, (190, 190, 190)), (2, (90, 90, 90))): im[g[..., ch] > 128] = col
    cells.ready(i, j); H = cv2.resize(cells.height((i * C, j * C, i * C + C, j * C + C)), (n, n)); gy, gx = np.gradient(cv2.GaussianBlur(H, (0, 0), 1.5) * s); im *= np.clip(1 - (gx * .5 + gy * .5), .45, 1.4)[..., None]; im = np.clip(im, 0, 255).astype("u1").copy(); P = lambda q: np.round(np.column_stack([(q[:, 0] - i * C) * s, (j * C + C - q[:, 1]) * s])).astype("i4")
    if R["water"] is not None: v, f = R["water"]; q = np.column_stack([v[:, 0] / 32 + C / 2, C / 2 - v[:, 1] / 32]) * s; [cv2.fillConvexPoly(im, q[t].round().astype("i4"), (200, 130, 60)) for t in f]
    T = R["trees"]; r, c = np.nonzero(T); k = s * cells.TREE
    for a, b in zip(r, c): h = T[a, b] & 63; cv2.circle(im, (int((b + .5) * k), int((a + .5) * k)), max(1, int((1 + h * .12) * s * .6)), ((40, 110, 40), (70, 80, 10), (60, 130, 130))[T[a, b] >> 6], -1)
    for b in R["bld"]: h = b["zt"] - b["zb"]; cv2.fillPoly(im, [P(np.array(b["poly"].exterior.coords))], (40, 40 + min(200, int(h * 8)), 255) if b["src"] == "survey" else (255, 0, 255))
    for b in R["bridges"]: cv2.polylines(im, [P(np.array(b["p"])[:, :2])], False, (0, 255, 255), int(b["w"] * s))
    for q, col in ((R["lamps"], (0, 220, 255)), (R["signals"], (0, 0, 255))):
        if len(q): [cv2.circle(im, tuple(p.tolist()), 3, col, -1) for p in P(q)]
    return im
if __name__ == "__main__": cv2.imwrite(sys.argv[1], np.hstack([plan(*map(int, a.split(",")), s=int(os.environ.get("S", 1))) for a in sys.argv[2:]]))
