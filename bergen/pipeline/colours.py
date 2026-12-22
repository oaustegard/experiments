"""Roof and wall colour per building, read from a posed photo. Writes work/colours.json {id: {roof, wall, nr, nw}} in linear RGB."""
import json, sys
import cv2
from camera import *
def lin(a): a = a / 255.0; return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def main(pose, photo):
    img = cv2.imread(photo); H, W = img.shape[:2]; p = np.load(pose); B, V, F, I = scene()
    P, D = project(p, V, W, H); zb, ib = raster(P, D, F, I, W, H)
    g = grid.load("dom025"); a = np.nan_to_num(np.array(g.a)); s = 8; a = a.reshape(a.shape[0]//s, s, -1, s).max((1, 3)); a[:500, :450] = 0
    n, m = a.shape; yy, xx = np.mgrid[0:n, 0:m]; X = np.column_stack([CORE[0] + (xx.ravel()+.5)*2, CORE[3] - (yy.ravel()+.5)*2, a.ravel()])
    k = (np.arange((n-1)*(m-1)) + np.repeat(np.arange(n-1), m-1)); f = np.concatenate([np.column_stack([k, k+1, k+m]), np.column_stack([k+1, k+m+1, k+m])]).astype("i8")
    P2, D2 = project(p, X.astype("f8"), W, H); zd, _ = raster(P2, D2, f, np.zeros(len(f), "i4"), W, H, 60.0)
    ok = (ib >= 0) & (zd > zb - 15)
    er = cv2.erode((ok & (cv2.erode(ib.astype("f4"), np.ones((3, 3))) == ib) & (cv2.dilate(ib.astype("f4"), np.ones((3, 3))) == ib)).astype("u1"), None) > 0
    L = lin(img[..., ::-1].astype("f4")); out = {}
    r, c = np.nonzero(er); ids = ib[r, c]; o = np.argsort(ids, kind="stable"); r, c, ids = r[o], c[o], ids[o]
    u, st = np.unique(ids, return_index=True); st = np.append(st, len(ids))
    for q, i0, i1 in zip(u, st[:-1], st[1:]):
        if i1 - i0 < 8: continue
        px = L[r[i0:i1], c[i0:i1]]; y = px @ [.21, .72, .07]
        green = (px[:, 1] > px[:, 0] * 1.12) & (px[:, 1] > px[:, 2] * 1.25)
        if green.mean() > .5: continue
        px, y = px[~green], y[~green]
        lo, hi = (np.percentile(y, [30, 80]) if q % 2 == 0 else np.percentile(y, [55, 92]))
        col = np.median(px[(y >= lo) & (y <= hi)], 0); d = out.setdefault(B[q // 2]["id"], {})
        d["wall" if q % 2 else "roof"] = [round(float(v), 4) for v in col]; d["nw" if q % 2 else "nr"] = int(i1 - i0)
    json.dump(out, open(WORK / "colours.json", "w")); print(len(out), "buildings;", sum("wall" in d for d in out.values()), "walls;", sum("roof" in d for d in out.values()), "roofs")
    w = np.array([d["wall"] for d in out.values() if "wall" in d]); print("wall luminance percentiles", np.percentile(w.mean(1), [5, 25, 50, 75, 95, 99]).round(3))
if __name__ == "__main__": main(sys.argv[1], sys.argv[2])
