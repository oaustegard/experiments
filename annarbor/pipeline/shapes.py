"""Outlines of the buildings, traced from the laser survey. The map's own outlines lie up to 2 m off here, and miss wings and porches.

  python3 shapes.py trace [I,J ...]     work/shapes/I_J.pkl: for each building of the map (and of the city's layer, where the map has none) its outline and the rectangles it is made of
  python3 shapes.py use                 puts them into work/feat/I_J.pkl, which cells.py builds from

Run after mapdata.py and rasters.py dom, before cells.py build. A building that the survey of 2017 does not show keeps the outline of the map.
Method: the outline of the map is slid onto the survey; roof cells near it (smooth, more than 1.9 m up, without trees) are turned into its frame; the lines where the roof ends or jumps
by more than 0.8 m cut that frame into boxes; the boxes that the roof fills make the building."""
import json, pickle, sys, time, urllib.parse, urllib.request
from multiprocessing import Pool
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "moco" / "pipeline"))
import cv2, numpy as np, shapely
from scipy import ndimage as ni
from shapely.geometry import Polygon, box
from common import *
import cells, grid, homes
from numba import njit
RES = .25; OVER = .4        # the roof reaches this far over the walls
CITY = "https://a2maps.a2gov.org/a2arcgis/rest/services/ImperviousSurfaces/MapServer/3"
def city():
    """The city's building outlines: number and polygon."""
    p = RAW / "city_buildings.pkl"
    if not p.exists():
        ids = json.loads(homes.get(CITY + "/query", True, where="1=1", returnIdsOnly="true", f="json"))["objectIds"]; out = []
        for k in range(0, len(ids), 1000): out += json.loads(homes.get(CITY + "/query", True, objectIds=",".join(map(str, ids[k:k + 1000])), outFields="OBJECTID,STORIES,Struc_Type", returnGeometry="true", outSR=EPSG, geometryPrecision=2, f="json"))["features"]
        pickle.dump([(f["attributes"]["OBJECTID"], f["attributes"]["STORIES"], f["attributes"]["Struc_Type"], Polygon(np.array(f["geometry"]["rings"][0]) - ORIGIN).buffer(0)) for f in out if f.get("geometry") and len(f["geometry"]["rings"][0]) > 3], open(p, "wb"))
    return pickle.load(open(p, "rb"))
def angle(poly):
    q = np.array(poly.simplify(.35).exterior.coords)[:-1]; e = np.roll(q, -1, 0) - q; L = np.hypot(*e.T); a = np.arctan2(e[:, 1], e[:, 0]); z = (L * np.exp(4j * a)).sum(); return np.angle(z) / 4, abs(z) / L.sum()
def turned(poly, H, M, o):
    """Direction of the long lines of the building: near that of the map's outline, where the sums of the roof's cells along both axes have the sharpest steps."""
    th, _ = angle(poly); x0, y0, x1, y1 = poly.bounds; r1, c0 = H.rc(x0 - 2.5, y0 - 2.5); r0, c1 = H.rc(x1 + 2.5, y1 + 2.5); r0, c0 = max(int(r0), 0), max(int(c0), 0); m = M[r0:int(r1) + 1, c0:int(c1) + 1]; r, c = np.nonzero(m)
    if len(r) < 60: return th
    p = np.column_stack([H.box[0] + (c + c0 + .5) * H.res, H.box[3] - (r + r0 + .5) * H.res]) - o; best = (-1., 0.)
    for d in np.radians(np.arange(-8, 8.1, 1)):
        q = p @ rot(th + d).T; s = 0.
        for k in (0, 1): s += (np.diff(np.histogram(q[:, k], np.arange(q[:, k].min() - 1.2, q[:, k].max() + 1.8, .6))[0].astype(float)) ** 2).sum()
        s *= 1 - .006 * abs(np.degrees(d))
        if s > best[0]: best = (s, d)
    return th + best[1]
def rot(t): return np.array([[np.cos(t), np.sin(t)], [-np.sin(t), np.cos(t)]])
def around(h): return np.stack([np.roll(h, s, (0, 1)) for s in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1))])
def roofcells(H):
    """Cells of the survey that belong to a roof: high, and level with their neighbours along some plane. The rim, which has fewer neighbours, is put back at the end."""
    h = np.nan_to_num(H); up = h > 1.9; m = up & ((np.abs(around(h) - h) < .55).sum(0) >= 5); lab, n = ni.label(m, np.ones((3, 3))); size = np.bincount(lab.ravel(), minlength=n + 1); m &= size[lab] > 16
    for _ in range(2): m |= up & ((np.abs(around(np.where(m, h, 99)) - h) < .8).sum(0) >= 2)
    return m
def peaks(E, least, apart):
    """Places along an axis where edges add up to more than `least` metres, the strongest first and `apart` cells from each other."""
    s = np.convolve(E, np.ones(5), "same"); out = []
    for k in np.argsort(-s):
        if s[k] * RES < least: break
        if all(abs(k - o) >= apart for o in out): out.append(int(k))
    return sorted(out)
def centre(E, k): a, b = max(0, k - 2), min(len(E), k + 3); w = E[a:b]; return float((np.arange(a, b) * w).sum() / max(w.sum(), 1e-9))
def trace(poly, others, H, M, Z):
    """Traces along the direction of the map's outline and along that of the survey, and keeps the one that fits better with fewer parts."""
    o = np.array(poly.centroid.coords[0]); a, _ = angle(poly); b = turned(poly, H, M, o); best = None
    for th in (a,) if abs(a - b) < .012 else (a, b):
        R = trace_at(poly, others, H, M, Z, th, o)
        if isinstance(R, str): best = best or R; continue
        A = [(q[2] - q[0]) * (q[3] - q[1]) for q, *_ in R["parts"]]; R["score"] = R["iou"] + .4 * float(np.average([p[4] for p in R["parts"]], weights=A)) - .012 * len(A)
        if best is None or isinstance(best, str) or R["score"] > best["score"]: best = R
    return best
def trace_at(poly, others, H, M, Z, th, o):
    """The parts of one building: angle, origin, foot, and for each part its rectangle (u0, v0, u1, v1) with the kind of its roof, the eaves and the slope. A word where the survey shows no such building."""
    R = rot(th); P0 = (np.array(poly.exterior.coords) - o) @ R.T; pad = 4.; u0, v0 = P0.min(0) - pad; u1, v1 = P0.max(0) + pad; nu, nv = int((u1 - u0) / RES) + 1, int((v1 - v0) / RES) + 1
    U, V = np.meshgrid(u0 + (np.arange(nu) + .5) * RES, v0 + (np.arange(nv) + .5) * RES); xy = np.column_stack([U.ravel(), V.ravel()]) @ R + o; r, c = H.rc(*xy.T); r, c = np.clip(np.round(r).astype(int), 0, H.a.shape[0] - 1), np.clip(np.round(c).astype(int), 0, H.a.shape[1] - 1); m = M[r, c].reshape(nv, nu); h = np.nan_to_num(H.a[r, c]).reshape(nv, nu)
    seed = np.zeros((nv, nu), "u1"); cv2.fillPoly(seed, [np.round((P0 - (u0, v0)) / RES - .5).astype(int)], 1)
    # the outline of the map slides onto the roof
    k = 9; pm = np.pad(m.astype("f4"), k); ring = cv2.dilate(seed, np.ones((9, 9), "u1")) - seed; best = (-9., 0, 0); ns, nr = max(seed.sum(), 1), max(ring.sum(), 1)
    for a in range(-k, k + 1, 1):
        for b in range(-k, k + 1, 1):
            w = pm[k + a:k + a + nv, k + b:k + b + nu]; s = float((w * seed).sum() / ns - .7 * (w * ring).sum() / nr) - .012 * np.hypot(a, b)
            if s > best[0]: best = (s, a, b)
    _, a, b = best; S = ni.shift(seed, (a, b), order=0).astype(bool); z0 = float(np.median(Z.a[r, c] - np.nan_to_num(H.a[r, c])))
    if (m & S).sum() < .35 * S.sum(): return "no roof"
    d = ni.distance_transform_edt(~S) * RES; own = d < 3.2
    if others is not None:       # cells nearer to a neighbour belong to it
        z = np.zeros((nv, nu), "u1")
        for g in others: cv2.fillPoly(z, [np.round(((np.array(g.exterior.coords) - o) @ R.T - (u0, v0)) / RES - .5 + (b, a)).astype(int)], 1)
        if z.any(): own &= d <= ni.distance_transform_edt(z == 0) * RES
    B = (m & own).astype("u1"); q = np.ones((5, 5), "u1"); B = cv2.morphologyEx(cv2.morphologyEx(B, cv2.MORPH_CLOSE, q), cv2.MORPH_OPEN, q) & own; lab, n = ni.label(B)
    if not n: return "nothing left"
    keep = np.bincount(lab[S], minlength=n + 1); keep[0] = 0
    if not keep.max(): return "nothing left"
    B = lab == keep.argmax(); hs = cv2.medianBlur(h.astype("f4"), 5)
    # lines: where the roof ends, and where it jumps
    Eu, Ev = np.abs(np.diff(B.astype(int), axis=1)).sum(0).astype(float), np.abs(np.diff(B.astype(int), axis=0)).sum(1).astype(float); I = cv2.erode(B.astype("u1"), np.ones((5, 5), "u1")) > 0; ju = (np.abs(hs[:, 3:] - hs[:, :-3]) > .9) & I[:, 3:] & I[:, :-3]; jv = (np.abs(hs[3:] - hs[:-3]) > .9) & I[3:] & I[:-3]; Ju, Jv = np.zeros(nu - 1), np.zeros(nv - 1); Ju[1:nu - 2] = ju.sum(0) / 3.; Jv[1:nv - 2] = jv.sum(1) / 3.
    lu, lv = peaks(Eu + Ju, 1.5, 4), peaks(Ev + Jv, 1.5, 4)
    if len(lu) < 2 or len(lv) < 2 or len(lu) * len(lv) > 260: return f"lines {len(lu)} {len(lv)}"
    fu, fv = [centre(Eu + Ju, k) + 1 for k in lu], [centre(Ev + Jv, k) + 1 for k in lv]; bu, bv = np.round(fu).astype(int), np.round(fv).astype(int); nu_, nv_ = len(lu) - 1, len(lv) - 1
    fill = np.array([[B[bv[y]:bv[y + 1], bu[x]:bu[x + 1]].mean() if bv[y + 1] > bv[y] and bu[x + 1] > bu[x] else 0 for y in range(nv_)] for x in range(nu_)]); inside = fill > .5
    lab, n = ni.label(inside)
    if n > 1: inside = lab == 1 + int(np.argmax([sum((bu[x + 1] - bu[x]) * (bv[y + 1] - bv[y]) for x in range(nu_) for y in range(nv_) if lab[x, y] == t + 1) for t in range(n)]))
    A = np.zeros_like(B)
    for x in range(nu_):
        for y in range(nv_):
            if inside[x, y]: A[bv[y]:bv[y + 1], bu[x]:bu[x + 1]] = True
    iou = (A & B).sum() / max((A | B).sum(), 1)
    # two boxes belong to one roof unless it jumps along most of the side they share
    jumpU = lambda x, y: ju[bv[y]:bv[y + 1], max(bu[x] - 4, 0):bu[x] + 1].any(1).mean() > .55 if bv[y + 1] > bv[y] else False; jumpV = lambda x, y: jv[max(bv[y] - 4, 0):bv[y] + 1, bu[x]:bu[x + 1]].any(0).mean() > .55 if bu[x + 1] > bu[x] else False
    JU = np.array([[jumpU(x, y) if x else False for y in range(nv_)] for x in range(nu_)]); JV = np.array([[jumpV(x, y) if y else False for y in range(nv_)] for x in range(nu_)]); left = inside.copy(); rect = []
    while left.any() and len(rect) < 14:
        top = (0,)
        for x in range(nu_):
            for y in range(nv_):
                if not left[x, y]: continue
                y2 = nv_
                for x2 in range(x, nu_):
                    if not left[x2, y] or x2 > x and JU[x2, y]: break
                    e = y
                    while e < y2 and left[x2, e] and not (x2 > x and JU[x2, e]) and not (e > y and JV[x2, e]): e += 1
                    y2 = min(y2, e)
                    if y2 <= y: break
                    s = (fu[x2 + 1] - fu[x]) * (fv[y2] - fv[y])
                    if s > top[0]: top = (s, x, y, x2 + 1, y2)
        if not top[0]: break
        _, x, y, x2, y2 = top; left[x:x2, y:y2] = False; rect.append((u0 + fu[x] * RES, v0 + fv[y] * RES, u0 + fu[x2] * RES, v0 + fv[y2] * RES))
    pts = np.column_stack([U.ravel(), V.ravel()]); z = Z.a[r, c] - z0; z[(H.a[r, c] < 1.6) | ~np.isfinite(z)] = np.nan
    rect = [q for q in rect if q[2] - q[0] > .5 and q[3] - q[1] > .5]
    if not rect: return "nothing left"
    if len(rect) > 1: rect = joined(rect, pts, z)
    parts = [(q, *fitted(q, pts, z, k == 0, rect)) for k, q in enumerate(rect)]
    return dict(th=float(th), o=o, z0=float(z0), parts=parts, iou=float(iou), shift=(b * RES, a * RES))
SIDES = "wsen"              # sides of a rectangle (u0, v0, u1, v1), in this order
KINDS = ("u", "v", "hip", "n", "s", "e", "w")
@njit(cache=True)
def rise(k, a, b, c, d, u, v):
    if k == 0: return min(v - b, d - v)
    if k == 1: return min(u - a, c - u)
    if k == 2: return min(min(v - b, d - v), min(u - a, c - u))
    return v - b if k == 3 else d - v if k == 4 else u - a if k == 5 else c - u
@njit(cache=True)
def quick(a, b, c, d, P, z, nk, lo, hi, S):
    """homes.fit, compiled: the kind of roof, eaves and slope that most points lie on."""
    n = int((hi - lo) / .1) + 1; best = (-1., 0, .5 * (lo + hi), S[len(S) // 2]); I = [i for i in range(len(z)) if a + .3 < P[i, 0] < c - .3 and b + .3 < P[i, 1] < d - .3 and z[i] == z[i]]
    if len(I) < 10: return best
    for k in range(nk):
        for s in S:
            h = np.zeros(n + 4)
            for i in I:
                j = int(np.floor((z[i] - s * rise(k, a, b, c, d, P[i, 0], P[i, 1]) - lo + .05) / .1))
                if 0 <= j < n: h[j + 2] += 1
            for j in range(n):
                g = (h[j] + h[j + 1] + h[j + 2] + h[j + 3] + h[j + 4]) / len(I) - (.03 if k == 2 else .02 if k > 2 else 0.)
                if g > best[0]: best = (g, k, lo + .1 * j, s)
    return best
@njit(cache=True)
def upon(q, r, k, e, s, P, z):
    """Share of the points inside the rectangle q that lie on the roof k, e, s over the rectangle r."""
    n = m = 0
    for i in range(len(z)):
        if q[0] + .3 < P[i, 0] < q[2] - .3 and q[1] + .3 < P[i, 1] < q[3] - .3 and z[i] == z[i]: n += 1; m += abs(z[i] - e - s * rise(k, r[0], r[1], r[2], r[3], P[i, 0], P[i, 1])) < .25
    return m / n if n > 6 else 1.
def fitted(q, pts, z, first=True, rect=()):
    """Kind, height of the eaves over the foot, slope and share of the survey's points that lie on that roof."""
    w = min(q[2] - q[0], q[3] - q[1]); big = (q[2] - q[0]) * (q[3] - q[1]) > 700; v = z[(pts[:, 0] > q[0]) & (pts[:, 0] < q[2]) & (pts[:, 1] > q[1]) & (pts[:, 1] < q[3])]; v = v[np.isfinite(v)]
    if len(v) < 6: return ("u", 2.6, 0., 0.)
    e = np.median(v); hit, k, eave, sl = quick(*map(float, q), pts, z, 3 if first else 7, max(1.7, e - 7), max(2., e + .6), np.array(homes.SLOPES[:1] if big else homes.SLOPES if w < 14 else homes.SLOPES[:8]))
    return (KINDS[k], float(eave), float(sl), float(hit)) if hit > .3 else ("u", float(np.percentile(v, 30)), 0., float(max(hit, 0)))
def joined(rect, pts, z):
    """Boxes side by side with the same ends become one where a single roof fits the survey in both of them as well as two do. Slivers go."""
    rect = [tuple(map(float, q)) for q in rect]; again = True; area = lambda r: (r[2] - r[0]) * (r[3] - r[1]); K = {}; fit = lambda q, first: K.setdefault((q, first), None) or K.__setitem__((q, first), fitted(q, pts, z, first)) or K[q, first]
    while again:
        again = False
        for a in range(len(rect)):
            for b in range(a + 1, len(rect)):
                p, q = rect[a], rect[b]; g = (min(p[0], q[0]), min(p[1], q[1]), max(p[2], q[2]), max(p[3], q[3]))
                if area(g) > 1.12 * (area(p) + area(q)): continue
                thin = min(min(t[2] - t[0], t[3] - t[1]) for t in (p, q)) < 1.3; k, e, sl, hit = fit(g, True); n = KINDS.index(k)
                if hit > .35 and all(upon(t, g, n, e, sl, pts, z) > (.3 if thin else .7) * fit(t, False)[3] for t in (p, q)): rect[a] = g; del rect[b]; again = True; break
            if again: break
    rect.sort(key=area, reverse=True); return rect[:1] + [r for r in rect[1:] if min(r[2] - r[0], r[3] - r[1]) > 1.2 and area(r) > 4]
def free(k, parts):
    """The sides of a part where no other part of the building adjoins."""
    q = parts[k][0]; U = [box(*p[0]) for m, p in enumerate(parts) if m != k]; out = []
    for s in range(4):
        e = [(q[0] - .3, q[1] + t * (q[3] - q[1])) if s == 0 else (q[0] + t * (q[2] - q[0]), q[1] - .3) if s == 1 else (q[2] + .3, q[1] + t * (q[3] - q[1])) if s == 2 else (q[0] + t * (q[2] - q[0]), q[3] + .3) for t in (.1, .3, .5, .7, .9)]; out.append(sum(any(u.contains(shapely.Point(p)) for u in U) for p in e) < 3)
    return out
def edges(T, step=.25):
    """The edges of the roof that stand free: for each the points along it in local metres, their heights over the foot, the way out, and the number of its part and side."""
    R = rot(T["th"]); out = []
    for k, (q, kind, e, sl, _) in enumerate(T["parts"]):
        for s, f in enumerate(free(k, T["parts"])):
            if not f: continue
            a, b = np.array([[(q[0], q[1]), (q[0], q[3])], [(q[0], q[1]), (q[2], q[1])], [(q[2], q[1]), (q[2], q[3])], [(q[0], q[3]), (q[2], q[3])]][s], float); L = np.hypot(*(b - a))
            if L < 1: continue
            n = max(2, int(L / step)); p = a + (b - a) * ((np.arange(n) + .5) / n)[:, None]; out.append((p @ R + T["o"], e + sl * homes.lift(kind, q, *p.T), np.array([(-1, 0), (0, -1), (1, 0), (0, 1)][s], float) @ R, k, s))
    return out
def walls(T):
    """The rectangles of the walls: the free sides set back by the overhang of the roof."""
    out = []
    for k, (q, *_) in enumerate(T["parts"]):
        g = list(q); w = min(q[2] - q[0], q[3] - q[1]); over = OVER if w > 5 else .25
        for s, f in enumerate(free(k, T["parts"])):
            if f: g[s] += over if s < 2 else -over
        if g[2] - g[0] > .6 and g[3] - g[1] > .6: out.append(tuple(g))
    return out
def merged(T):
    R = rot(T["th"]); g = shapely.union_all([box(*q).buffer(.04, join_style="mitre") for q in walls(T)]).buffer(-.04, join_style="mitre"); g = max(g.geoms, key=lambda p: p.area) if hasattr(g, "geoms") else g; g = Polygon(g.exterior).simplify(.02); return Polygon(np.array(g.exterior.coords) @ R + T["o"])
def block(k):
    i, j = k; t = time.time(); w = (i * C - 60, j * C - 60, i * C + C + 60, j * C + C + 60); H = grid.Grid(cells.roofed(w), w, .5); M = roofcells(H.a); Z = grid.Grid(cells.surface(w), w, .5)
    F = ORIG[k]; T = shapely.STRtree([g for _, _, g in F]) if F else None; inside = lambda g: i * C <= g.centroid.x < i * C + C and j * C <= g.centroid.y < j * C + C; out = {}; n = dict(traced=0, kept=0, added=0); WHY = {}
    todo = [(oid, t_, g) for oid, t_, g in F if inside(g)]
    for no, floors, kind, g in CITYB.get(k, []):       # what only the city has
        if g.area > 9 and inside(g) and (T is None or not any(F[q][2].intersection(g).area > .25 * min(g.area, F[q][2].area) for q in T.query(g))): todo.append((f"city{no}", dict(building="garage" if g.area < 75 else "yes", src="city"), g))
    for oid, t_, g in todo:
        near = [F[q][2] for q in T.query(g.buffer(6)) if F[q][0] != oid] if T else []; R = trace(g, near or None, H, M, Z) if 9 < g.area < 6000 else None
        why = R if isinstance(R, str) else None if not R else f"fills {R['iou']:.1f}" if R["iou"] < .72 else f"area {min(5, round(p0.area / g.area, 1) if (p0 := merged(R)) else 0)}{' small' if g.area < 40 else ''}" if not .4 * g.area < (p := merged(R)).area < 2.4 * g.area + 20 else "" if p.is_valid else "invalid"
        if why: WHY[why] = WHY.get(why, 0) + 1
        if why == "": out[oid] = (t_, p, R); n["traced"] += 1; n["added"] += oid[:4] == "city"
        elif oid[:4] != "city": out[oid] = (t_, g, None); n["kept"] += 1
    (WORK / "shapes").mkdir(exist_ok=True); part = WORK / "shapes" / f"{i}_{j}.part"; part.write_bytes(pickle.dumps(out)); part.rename(part.with_suffix(".pkl")); return k, n | {"why " + a: b for a, b in WHY.items()}, time.time() - t
def load_city(K):
    q = {}
    for no, floors, kind, g in city():
        c = g.centroid
        for i in {int((c.x - 60) // C), int((c.x + 60) // C)}:
            for j in {int((c.y - 60) // C), int((c.y + 60) // C)}: q.setdefault((i, j), []).append((no, floors, kind, g))
    return q
def use():
    """The traced outlines take the place of the map's in work/feat; the map's stay beside them as bld0."""
    A = {}
    for p in (WORK / "shapes").glob("*.pkl"): A |= pickle.load(open(p, "rb"))
    ids, geo = list(A), [A[k][1] for k in A]; T = shapely.STRtree(geo)
    for p in (WORK / "feat").glob("*.pkl"):
        i, j = map(int, p.stem.split("_")); F = pickle.load(open(p, "rb")); F.setdefault("bld0", F["bld"]); F["bld"] = [(ids[q], A[ids[q]][0] | (dict(parts=A[ids[q]][2]) if A[ids[q]][2] else {}), geo[q]) for q in sorted(T.query(box(i * C - 120, j * C - 120, i * C + C + 120, j * C + C + 120), predicate="intersects"))]; pickle.dump(F, open(p, "wb"))
    print(len(A), "buildings,", sum(v[2] is not None for v in A.values()), "traced")
if __name__ == "__main__":
    import region
    cmd, *a = sys.argv[1:]
    if cmd == "trace":
        K = [tuple(map(int, q.split(","))) for q in a] or region.candidates(); CITYB = load_city(K); ORIG = {}
        for k in K:
            F = pickle.load(open(WORK / "feat" / f"{k[0]}_{k[1]}.pkl", "rb")); ORIG[k] = F.get("bld0") or F["bld"]
        t0 = time.time(); S = {}
        with Pool(int(os.environ.get("JOBS", 4))) as p:
            for k, n, s in p.imap_unordered(block, K):
                for q, v in n.items(): S[q] = S.get(q, 0) + v
                if len(K) < 12 or n["traced"] > 900: print(k, {q: v for q, v in n.items() if v > 9}, f"{s:.0f}s", flush=True)
        print(len(K), "blocks", S, f"{time.time() - t0:.0f}s")
    elif cmd == "use": use()
