"""Asphalt between the end of Nordhordlandsbrua's deck and the E39 on Flatøy. Run once, after ground.py, export.py and past.py.

ground.py paints no ways that the map calls bridges. The map's bridge ends 15 m past the abutment where the page's deck ends (s = 1643 in js/bridges.js), and those metres were left as gravel,
so cars and the road bike had no road there. This draws them into data/flatoy/groundA.webp and past/1996a.webp, the pictures with today's roads; the bridge opened in 1994.
A second run finds the asphalt and changes nothing.   python3 landing.py path/to/oaustegard.github.io/fun-and-games/bergen"""
import json, sys
from pathlib import Path
import cv2, numpy as np, shapely
from shapely.geometry import LineString
WEB = Path(sys.argv[1]) / "data/flatoy"; END, K, SD = 1643, 4, 24.
RIGHT, LEFT = -4.75, 4.1         # the carriageway across the deck, in metres to the left of the mapped line; the foot path begins beyond it

S = json.loads((WEB / "scene.json").read_text()); X0, _, _, Y1 = S["core"]; B = next(q for q in S["spans"] if q["name"] == "Nordhordlandsbrua")
P = np.vstack([np.array(B["p"]), np.array(B["approach"][1])[1:]])[:, :2]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.arange(END - 5, END + 34, 1.); c = np.column_stack([np.interp(t, s, P[:, k]) for k in (0, 1)]); d = np.gradient(c, axis=0); n = np.column_stack([-d[:, 1], d[:, 0]]) / np.hypot(*d.T)[:, None]
road = shapely.Polygon(np.vstack([c + n * LEFT, (c + n * RIGHT)[::-1]])); a, b = LineString(c).interpolate(8), LineString(c).interpolate(16)
for name in ("groundA.webp", "past/1996a.webp"):
    im = cv2.imread(str(WEB / name)); was = im.copy(); at = lambda q: im[int(Y1 - q.y), int(q.x - X0), 2]
    if min(at(a), at(b)) > 180: print(name, "has the road already"); continue
    x0, y0, x1, y1 = (np.array(road.bounds) + [-9, -9, 9, 9]).round().astype(int); w = np.s_[Y1 - y1:Y1 - y0, x0 - X0:x1 - X0]; x, y = np.meshgrid(x0 + (np.arange((x1 - x0) * K) + .5) / K, y1 - (np.arange((y1 - y0) * K) + .5) / K); R = shapely.contains_xy(road, x, y); X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y1, y0, -1) - .5); far = shapely.distance(road, shapely.points(X, Y)); mix = np.clip((7 - far) / 2, 0, 1)
    old = im[w][..., 2].astype("f4"); m = R | (cv2.resize(old, None, fx=K, fy=K, interpolation=cv2.INTER_LINEAR) > 128)
    def field(m): m = m.astype("u1"); q = np.clip((cv2.distanceTransform(m, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - m, cv2.DIST_L2, 5)) / K, -5.3, 5.3); return np.clip(128 + cv2.resize(q, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA) * SD, 0, 255)
    im[w][..., 2] = np.round(old * (1 - mix) + field(m) * mix)
    for k in (0, 1): g = im[w][..., k].astype("f4"); im[w][..., k] = np.round(np.minimum(g, np.where(far < 7, field(~m), 255)))      # no grass and no paving on the road
    cv2.imwrite(str(WEB / name), im, [cv2.IMWRITE_WEBP_QUALITY, 90]); q = cv2.imread(str(WEB / name)).astype(int); e = np.abs(q - was); e[w] = 0; print(name, (WEB / name).stat().st_size, "bytes, change elsewhere: mean %.2f, 99.9%% below %d" % (e.mean(), np.percentile(e, 99.9)))
