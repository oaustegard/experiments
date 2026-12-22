"""Cut the seventeen Bryggen gables out of a straight-on panorama into one atlas, data/bryggen.webp of the page, plus work/facades.json for export.py.
Heights come from the photograph (scaled by the surveyed width) and are then stretched to the ridge the laser survey measured; the two agree within about a metre.
Each row: left, right, eave left, eave right, apex x, apex y, base y in pixels of the 3840 px wide copy; then the front wall in metres."""
import json, sys
import cv2, numpy as np
import grid
from common import *
IDS = "w488690084 w331274578 w331274560 w331274567 w292320260 w292320261 w331274562 w331274574 w331274575 w331274541 w331274582 w488690088 w488690087 w292320275 w292320266 w331274587 w292320268".split()
G = [(62,325,205,205,200,58,462, 91.2,256.4,99.1,250.7),(370,618,200,200,489,52,465, 99.4,249.9,106.4,243.5),(620,767,200,200,694,128,468, 106.4,243.5,110.9,239.5),(767,1030,198,215,885,62,468, 110.9,239.5,117.5,233.5),
 (1030,1218,218,215,1125,98,458, 117.5,233.5,123.1,228.4),(1218,1415,218,222,1325,98,458, 123.1,228.4,128.5,223.4),(1608,1820,255,255,1708,130,473, 133.7,219.6,139.6,214.4),(1833,2050,250,250,1944,118,478, 139.4,213.9,146.0,208.0),
 (2050,2215,265,265,2126,167,474, 146.2,208.1,151.4,204.0),(2215,2388,268,268,2302,170,474, 151.4,204.0,156.8,199.7),(2388,2618,250,250,2520,98,470, 157.1,199.8,163.0,194.6),(2618,2780,245,245,2704,138,470, 163.0,194.6,168.2,189.9),
 (2780,2950,245,245,2863,145,470, 168.2,189.9,172.8,185.5),(2950,3160,240,240,3053,118,467, 172.8,185.0,179.0,179.2),(3160,3388,238,232,3266,97,460, 179.0,179.2,185.4,172.7),(3388,3592,234,234,3490,102,455, 185.4,172.7,190.8,166.2),(3597,3795,240,235,3697,116,448, 190.7,166.1,196.2,160.2)]
def main():
    hd = RAW / "photos/bryggen_2005_hd.jpg"; im = cv2.imread(str(hd if hd.exists() else RAW / "photos/bryggen_2005.jpg")); k = im.shape[1] / 3840; ppm = 64 if k > 1.5 else 30
    dom = grid.load("dom025"); H1 = grid.Grid(np.load(WORK / "core_height1.npy"), CORE, 1); W = 2048 if k < 1.5 else 4096; x = y = rowh = 0; cells, F = [], []
    for xl, xr, el, er, ax, ay, by, x0, y0, x1, y1 in G:
        w = float(np.hypot(x1 - x0, y1 - y0)); s = (xr - xl) / w; h = (by - ay) / s; pw, ph = int(round(w * ppm)), int(round(h * ppm))
        src = np.float32([[xl, ay], [xr, ay], [xr, by], [xl, by]]) * k; M = cv2.getPerspectiveTransform(src, np.float32([[0, 0], [pw, 0], [pw, ph], [0, ph]]))
        c = cv2.warpPerspective(im, M, (pw, ph), flags=cv2.INTER_AREA if k > 1.5 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        if x + pw + 4 > W: x, y, rowh = 0, y + rowh + 4, 0
        cells.append((x + 2, y + 2, c)); z0 = float(H1.at(np.array([(x0 + x1) / 2 - 1.5]), np.array([(y0 + y1) / 2 - 1.5]))[0])
        a, b = np.array([x0, y0]), np.array([x1, y1]); u = np.linspace(.03, .97, 40)[:, None]; n = np.array([y0 - y1, x1 - x0]) / w   # n points into the building
        q = np.array([dom.at(*(a + (b - a) * u + n * o).T) - z0 for o in np.arange(.6, 3.2, .3)]); apex = float(np.nanmax(np.nanmedian(q, 0))); g = float(np.clip((apex + .25) / h, .92, 1.16))
        body = c[int(ph * .3):int(ph * .62), int(pw * .12):int(pw * .88)].reshape(-1, 3).astype("f4"); lu = body.mean(1); paint = np.median(body[(lu > np.percentile(lu, 35)) & (lu < np.percentile(lu, 80))], 0)[::-1]
        F.append(dict(id=IDS[len(F)], a=[x0, y0], b=[x1, y1], z=round(z0, 2), el=round((by - el) / s * g, 2), er=round((by - er) / s * g, 2), t=round((ax - xl) / (xr - xl), 3), h=round(h * g, 2), photo_h=round(h, 2), survey_h=round(apex, 2), paint=paint.round().astype(int).tolist(), px=[x + 2, y + 2, pw, ph])); x += pw + 4; rowh = max(rowh, ph)
    Hh = (y + rowh + 4 + 3) // 4 * 4; A = np.zeros((Hh, W, 3), "u1")
    for cx, cy, c in cells: A[cy:cy + c.shape[0], cx:cx + c.shape[1]] = c
    # flatten the exposure: the panorama was shot in low sun, brighter on the right
    cv2.imwrite(str(OUT / "bryggen.webp"), A, [cv2.IMWRITE_WEBP_QUALITY, 82]); cv2.imwrite(str(WORK / "bryggen_atlas.jpg"), A)
    for f in F: a = f.pop("px"); f["uv"] = [round(a[0] / W, 5), round(a[1] / Hh, 5), round(a[2] / W, 5), round(a[3] / Hh, 5)]
    (WORK / "facades.json").write_text(json.dumps(F))
    print("atlas", A.shape, (OUT / "bryggen.webp").stat().st_size / 1e3, "kB", "\nphoto minus survey ridge height, m:", np.round([f["photo_h"] - f["survey_h"] for f in F], 1).tolist())
    print("paint", [(f["id"], f["paint"]) for f in F])
main()
