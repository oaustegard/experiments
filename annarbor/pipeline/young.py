"""Buildings that went up after the laser survey of 2017: their heights, read from the city's photographs.

  python3 young.py read [I,J ...]    work/young/I_J.pkl: a height for each building that the survey shows as open ground, with how sure it is
  python3 young.py test [I,J ...]    the same reading for buildings whose height the survey knows
  python3 young.py lay               work/young.pkl: what area.later puts into the survey: a roof for each of them, and the roofs of Wolverine Village, traced by hand below
  python3 young.py gone [I,J ...]    work/gone.pkl: buildings of the survey that have been pulled down since
  python3 young.py village           after levels.py cut, the outlines and pieces of Wolverine Village as they were traced

A roof of height h lies h L beside its place in a photograph (lean.py knows L for each year), and L differs from year to year. The outline of the map, slid along, fits the
edges of all the pictures at once only at the true height. The map's outline may itself be off by a metre or two, the same way in every picture, and that is allowed for."""
import re, pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely
from numba import njit
from photos import *
from shapely.geometry import box
from lean import slopes
HIGH = np.arange(2.5, 80, .25); FAR, G_ = 4.8, .3        # heights that are tried; metres that the map may be off, and the step of the table of shifts
def ring(g, step=.35):
    """Points along an outline with the direction across it, corners left out."""
    P, N_ = [], []
    for r in [g.exterior, *[h for h in g.interiors if shapely.Polygon(h).area > 40]]:
        c = np.array(r.coords)
        for a, b in zip(c[:-1], c[1:]):
            l = np.hypot(*(b - a))
            if l < 1.2: continue
            t = np.arange(.3, l - .3, step)[:, None] / l; P.append(a + (b - a) * t); N_.append(np.repeat([[(b - a)[1] / l, -(b - a)[0] / l]], len(t), 0))
    return (np.vstack(P), np.vstack(N_)) if P else (np.zeros((0, 2)), np.zeros((0, 2)))
@njit(cache=True)
def table(gx, gy, P, Nm, A, x0, y0, nx, ny):
    """Mean strength of the edges below the outline for each shift of a grid; A takes metres to pixels."""
    H, W = gx.shape; out = np.zeros((ny, nx), "f4"); n = len(P)
    for a in range(ny):
        for b in range(nx):
            dx, dy = x0 + b * G_, y0 + a * G_; ux, uy = A[0, 0] * dx + A[0, 1] * dy, A[1, 0] * dx + A[1, 1] * dy; s = 0.
            for i in range(n):
                c, r = int(P[i, 0] + ux + .5), int(P[i, 1] + uy + .5)
                if 0 <= c < W and 0 <= r < H: s += abs(gx[r, c] * Nm[i, 0] + gy[r, c] * Nm[i, 1])
            out[a, b] = s / n
    return out
def read(g, fits, years):
    """Height of the roof over an outline g. Two things have to agree: the outline lies on edges in every picture, moved by the lean of that picture and by one error of the map; and the roof looks the
    same in every picture at the places where a roof of that height would lie. A building may be missing in the older pictures: the last two, three or more of them are tried."""
    P, n0 = ring(g)
    if len(P) > 700: k = np.linspace(0, len(P) - 1, 700).astype(int); P, n0 = P[k], n0[k]
    if len(P) < 20: return None
    k = int(round(FAR / G_)); o = np.arange(-k, k + 1) * G_; ox, oy = np.meshgrid(o, o); far = .05 * np.hypot(ox, oy); x0, y0, x1, y1 = g.bounds; st = max(.3, np.sqrt(g.area / 5000)); X, Y = np.meshgrid(np.arange(x0 - 1.5, x1 + 1.5, st), np.arange(y0 - 1.5, y1 + 1.5, st)); m = shapely.contains_xy(g.buffer(1.2), X, Y); I = np.column_stack([X[m], Y[m]]); E, V, have = [], [], []
    for y in years:
        f = fits.get(y)
        if f is None or not np.isfinite(f).all(): continue
        L, b = np.asarray(f[:2], float), np.asarray(f[2:4], float); S = b + HIGH[:, None] * L; lo, hi = S.min(0) - FAR - G_, S.max(0) + FAR + G_; q = Patch(y, (*(np.minimum(P.min(0), I.min(0)) + lo - 1), *(np.maximum(P.max(0), I.max(0)) + hi + 1)))
        if not q.ok: continue
        gx, gy = slopes(q.a); n = n0 @ np.linalg.inv(q.M); n /= np.hypot(*n.T)[:, None]; nx, ny = [int((hi[a] - lo[a]) / G_) + 2 for a in (0, 1)]; T_ = table(gx, gy, q.px(P) / 2, n, q.M / 2, lo[0], lo[1], nx, ny); T_ = (T_ - T_.mean()) / max(T_.std(), 1e-6)
        r, c = (S[:, 1] - lo[1]) / G_, (S[:, 0] - lo[0]) / G_; mx, my = c[:, None, None] + ox / G_, r[:, None, None] + oy / G_; E.append(cv2.remap(T_, mx.reshape(len(HIGH), -1).astype("f4"), my.reshape(len(HIGH), -1).astype("f4"), cv2.INTER_LINEAR).reshape(mx.shape))
        l = np.log(cv2.resize(q.a, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA).astype("f4").mean(2) + 12); l = np.clip(l - cv2.GaussianBlur(l, (0, 0), 14), -.5, .5); l = cv2.GaussianBlur(l, (0, 0), 1.5); p0 = q.px(I) / 2 - .25; d = S @ q.M.T / 2; v = cv2.remap(l, (p0[None, :, 0] + d[:, None, 0]).astype("f4"), (p0[None, :, 1] + d[:, None, 1]).astype("f4"), cv2.INTER_LINEAR); v = v - v.mean(1, keepdims=True); V.append(v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-6)); have.append(y)
    if len(E) < 2: return None
    best = None
    for w in range(2, len(E) + 1):
        e = (np.mean(E[-w:], 0) - far).reshape(len(HIGH), -1); edge = e.max(1); pairs = [(i, j) for i in range(len(V) - w, len(V)) for j in range(i + 1, len(V))]; same = np.mean([(V[i] * V[j]).sum(1) for i, j in pairs], 0); v = edge / 3 + 2.2 * same; k = int(v.argmax()); other = np.abs(HIGH - HIGH[k]) > 2.5; t = v[k] + .06 * w
        if best is None or t > best[0]: best = (t, float(HIGH[k]), float(edge[k]), float(v[k] - v[other].max()), float(same[k]), w)
    return best[1:]        # height, strength of the edges, margin over the next best height, likeness of the roof, pictures used
OLD, NEW = ("2015Color", "2018Color"), ("2025Color", "2026Color")
def stands(a):
    """How well the outline of a roof of known height, moved by the lean, lies on edges in each picture (in standard deviations of what other places give), and how alike the roof looks in pairs of pictures."""
    g, h, fits = a; cv2.setNumThreads(1); P, n0 = ring(g)
    if len(P) > 500: k = np.linspace(0, len(P) - 1, 500).astype(int); P, n0 = P[k], n0[k]
    if len(P) < 20: return None
    x0, y0, x1, y1 = g.bounds; st = max(.35, np.sqrt(g.area / 3000)); X, Y = np.meshgrid(np.arange(x0, x1, st), np.arange(y0, y1, st)); m = shapely.contains_xy(g, X, Y); I = np.column_stack([X[m], Y[m]]); E, V = {}, {}; far = 2.4; o = np.arange(-8, 9) * G_; ox, oy = np.meshgrid(o, o)
    for y in OLD + NEW:
        f = fits.get(y)
        if f is None or not np.isfinite(f).all(): continue
        c = np.asarray(f[2:4], float) + h * np.asarray(f[:2], float); lo = c - 7.2; q = Patch(y, (*(np.minimum(P.min(0), I.min(0)) + lo - 1), *(np.maximum(P.max(0), I.max(0)) + c + 8.2)))
        if not q.ok: continue
        gx, gy = slopes(q.a); n = n0 @ np.linalg.inv(q.M); n /= np.hypot(*n.T)[:, None]; T_ = table(gx, gy, q.px(P) / 2, n, q.M / 2, lo[0], lo[1], 49, 49); T_ = (T_ - T_.mean()) / max(T_.std(), 1e-6); v = T_[16:33, 16:33] - .12 * np.hypot(ox, oy) / G_ * G_; r, k = np.unravel_index(v.argmax(), v.shape); E[y] = float(v[r, k]); s_ = c + (o[k], o[r])
        l = np.log(q.a.astype("f4").mean(2) + 12); l = cv2.GaussianBlur(np.clip(l - cv2.GaussianBlur(l, (0, 0), 24), -.5, .5), (0, 0), 2.5); u = q.px(I + s_).astype("f4"); w = 256; u = np.pad(u, ((0, -len(u) % w), (0, 0)), "edge").reshape(-1, w, 2); z = cv2.remap(l, u[..., 0].copy(), u[..., 1].copy(), cv2.INTER_LINEAR).ravel()[:len(I)]; z = z - z.mean(); V[y] = z / max(np.linalg.norm(z), 1e-6)
    return E, {(p, q): float(V[p] @ V[q]) for p in V for q in V if p < q}
# ---- Wolverine Village, open since August 2026: its roofs as they lie in the picture of 2026, x0, y0, x1, y1 in local metres, and their height over the ground. A roof with "x" or "y" is a gable
# with its ridge that way: the height is that of its eaves, and the rise of the roof follows. Heights: the shift between the pictures of 2025 and 2026, held against roofs near by that the survey
# knows, then all of them times TRUE, which makes the shadows of Building 5 in 2026 (19.8 m for a wing, 23.5 m for a tower) right against that of Fletcher Hall, 11.6 m in the survey. Good to
# about a metre and a half. The university gives Building 1 seven storeys.
LEAN26 = np.array([.11, .115]); TRUE = .955
VILLAGE = {
"Building 1": [(545.6, -427.8, 589.5, -414.5, 23.5), (589, -466, 604, -428.6, 23.5), (531, -433.6, 545.6, -419.3, 26.7), (531, -441, 544, -433.6, 23.5), (532.5, -446.2, 541, -441, 19, "y", .7), (591, -429, 605.4, -416, 26.7), (592, -416, 604.8, -410.2, 19.5, "y", .95), (530.8, -419.3, 544, -409.8, 19.5, "y", .95),
    (506, -433.4, 531, -420, 13.6, "x", .82), (511, -420.1, 519.6, -413.8, 13.6, "y", 1.2), (510.6, -436, 520.2, -433.3, 13.6, "y", 1.1), (589.8, -480.8, 605, -465.8, 29.5), *[(x - 1.6, y - 1.6, x + 1.6, y + 1.6, 31.2) for x in (591.4, 603.4) for y in (-467.4, -479.3)],
    (514.7, -452.5, 527.5, -436, 5.), (527.5, -482.4, 543, -446.4, 9.5), (534.6, -467, 540, -451, 12.6), (543, -467.3, 555, -454.6, 9.), (555, -467.3, 587, -464.2, 9.), (543, -454.6, 589, -427.8, 5.5), (555, -464.2, 589, -454.6, 5.), (546.8, -483, 582.6, -467.2, 8.5, "x", .72), (582.6, -481, 590, -464.2, 5.)],
"Building 2": [(604, -438.3, 648, -422.4, 21), (648, -429.7, 662.2, -421.1, 24.5), (648, -452.5, 662, -429.7, 21), (648, -460.8, 662, -452.4, 24.5), (648.3, -421.2, 661.9, -414.8, 17.6, "y", .9), (647.3, -467.4, 660.9, -460.7, 17.6, "y", .9)],
"Building 3": [(545, -507.6, 576.2, -494, 17.4, "x", .95), (557.3, -510, 568.8, -499.2, 24.5), ((554.2, -507.6), (569.4, -507.6), (569.4, -527), (578.6, -544.5), (572, -553), (564.6, -553), (554.8, -530), 21), (565, -553.4, 580.6, -543.5, 24.5), (567, -563.2, 580, -553.3, 17.6, "y", .9), (580.6, -559.6, 596, -547, 21), (595.9, -560, 603.1, -546.4, 24.5), (603, -560, 607.7, -547, 17.6, "x", .9), ((569.4, -507.6), (574.6, -507.6), (574.6, -527), (583, -543.5), (578.2, -543.5), (569.4, -527), 4.8)],
"Building 4": [(647, -497, 660.6, -481.7, 17.4, "y", .9), (653.2, -500.9, 661.7, -492, 23.5), (642.2, -509, 648, -495.4, 17.4, "x", .9), (647.5, -512.4, 660.4, -500.8, 24.5), (646, -541.8, 658.6, -512.3, 21), (646, -553.2, 659.2, -541.7, 24.5), (646, -560.2, 660, -553, 17.6, "y", .9), (639, -560.2, 646.1, -547, 17.6, "x", .9), (640, -547, 646.1, -509, 4.8)],
"Building 5": [(592.8, -594.4, 603.7, -578.8, 24.5), (603.7, -594.6, 642.8, -579.4, 21), (642.8, -594.9, 653.8, -579.5, 24.5), (590.5, -578.9, 601.1, -573.8, 17.6, "y", 1.), (645.8, -579.6, 656.6, -574.6, 17.6, "y", 1.), (585.4, -594.9, 592.9, -583.3, 17.6, "x", .95), (653.7, -595, 659.6, -585, 17.6, "x", .95), (586.8, -583.4, 592.8, -579.8, 19), (653.7, -585.1, 658.8, -580.8, 19),
    (590.4, -612.3, 602.7, -594.4, 21), (642.4, -612.8, 655.7, -594.8, 21), (586.2, -627.6, 614.6, -612.2, 17.4, "x", .84), (630.2, -628, 658.7, -612.7, 17.4, "x", .84), (592.7, -617, 602.3, -611.8, 24.5), (643.5, -618, 653.6, -612.4, 24.5), (586.2, -626.8, 590.6, -622.6, 21), (610.4, -627.2, 614.6, -622.8, 21), (630.8, -627.2, 635, -622.8, 21), (654.4, -627.2, 658.6, -622.8, 21), (581.6, -614.2, 590.5, -594.8, 4.8)]}
def village():
    """For each building its roofs in plan: polygon, height, and for a gable the ridge's direction and slope."""
    out = {}
    for n, R in VILLAGE.items():
        for r in R:
            if isinstance(r[0], tuple): g, h, rest = shapely.Polygon(r[:-1]), r[-1], ()
            else: g, h, rest = box(*r[:4]), r[4], r[5:]
            h *= TRUE; out.setdefault(n, []).append((shapely.transform(g, lambda c: c - LEAN26 * h), h, *rest))
    return out
def named():
    import region
    for p in sorted((WORK / "feat").glob("*.pkl")):
        F = pickle.load(open(p, "rb"))
        for i, t, g in F.get("bld0") or F["bld"]:
            if (t.get("name") or "").startswith("Wolverine Village"): yield p, i, t["name"][-10:], g
TOWN = (400., 450.)
def sane(h, tags, area, at=TOWN):
    """A height read from the pictures that its number of floors or its size makes impossible gives way to the usual one: a coffee shop was once read as 68 m."""
    said = float(tags.get("height") or 0); n = float(tags.get("building:levels") or 0)
    if said > 2.4 and abs(said * 10 - round(said * 10)) < 1e-3: return h
    if n: return h if 2.6 * n - .5 <= h <= 5.2 * n + 4 else 3.3 * n + .7 if area < 420 else 3.7 * n
    if area < 320: top = 7 if area < 60 else 10 if area < 150 else 13; return h if h <= top else 3. if area < 60 else 5.5 if area < 150 else 7.
    name = (tags.get("name") or "").lower()
    if tags.get("tourism") == "hotel" or tags.get("building") == "hotel" or re.search(r"\b(inn|hotel|suites)\b", name): return h if 9 < h < 25 else 13.4       # four floors, as chains build them
    if "school" in name: return min(h, 9.)
    if h > (45 if np.hypot(at[0] - TOWN[0], at[1] - TOWN[1]) < 700 else 19): return said * 1.15 if said > 4 else 9.9       # towers stand in the middle of town only
    return h
def lay():
    """What stands on the ground now: (clear, polygon, height, ridge, slope, house). Heights of roofs over the ground."""
    out = []; V = village(); mine = {i for _, i, _, _ in named()}; since = {i: "2026Color" for i in mine}       # in 2025 it had no bricks yet
    for n, R in V.items(): out.append((shapely.union_all([r[0].buffer(.05) for r in R]).buffer(1), None, 0, None, 0, False)); out += [(None, r[0], r[1], *(r[2:] or (None, 0)), False) for r in R]
    n = 0
    for p in sorted((WORK / "young").glob("*.pkl")):
        for i, (g, tags, r, h) in pickle.load(open(p, "rb")).items():
            if i in mine: continue
            h = sane(h, tags, g.area, g.centroid.coords[0]); since[i] = YEARS[-int(r[-1])] if r else YEARS[-2]; home = g.area < 420 and tags.get("building") not in ("commercial", "retail", "industrial", "garage", "parking", "office"); out += [(g.buffer(1), None, 0, None, 0, False), (None, g, h, None, 0, home)]; n += 1
    f = WORK / "gone.pkl"; G = pickle.load(open(f, "rb")) if f.exists() else {}; out += [(g.buffer(1.2), None, 0, None, 0, False) for g in G.values()]
    pickle.dump(out, open(WORK / "young.pkl", "wb")); pickle.dump(since, open(WORK / "since.pkl", "wb")); print(n, "buildings and", sum(map(len, V.values())), "roofs of Wolverine Village")
def pieces():
    """The outline and the pieces of the village's buildings: the highest roof wins where two overlap."""
    V = village()
    for p, i, n, g in list(named()):
        R = sorted(V[n], key=lambda r: -(r[1] + (3 if len(r) > 2 else 0))); done = shapely.Polygon(); out = []
        for g2, *_ in R:
            q = g2.difference(done.buffer(.01, join_style="mitre")); done = done.union(g2); out += [c for c in getattr(q, "geoms", [q]) if c.geom_type == "Polygon" and c.area > 3 and c.buffer(-.4).area > 0]
        whole = done.buffer(.2, join_style="mitre").buffer(-.2, join_style="mitre"); whole = max(getattr(whole, "geoms", [whole]), key=lambda c: c.area); f = WORK / "shapes" / p.name; S = pickle.load(open(f, "rb"))
        if i in S:
            S[i] = (S[i][0], whole, None); pickle.dump(S, open(f, "wb")); f = WORK / "levels" / p.name; L = pickle.load(open(f, "rb")); L[i] = [shapely.Polygon(c.exterior) for c in out]; pickle.dump(L, open(f, "wb")); print(n, len(out), "pieces", round(whole.area), "m2, on the map", round(g.area))
def missing(k):
    """Buildings of the map where the survey shows open ground."""
    B = pickle.load(open(WORK / "cells" / f"{k[0]}_{k[1]}.pkl", "rb"))["bld"]; return [b for b in B if b["src"] == "map" and b["poly"].area > 45]
def job(a):
    g, fits, years = a; cv2.setNumThreads(1); return read(g, fits, years)
def leans():
    out = {}
    for y in YEARS:
        p = WORK / "lean" / f"{y}.npz"
        if p.exists():
            z = np.load(p)
            for i, f in zip(z["id"], z["fit"]): out.setdefault(str(i), {})[y] = f
    return out
if __name__ == "__main__":
    cmd, *a = sys.argv[1:]; cells_ = {tuple(map(int, q.split(","))) for q in a} or None; LE = leans(); t = time.time()
    if cmd == "lay": lay()
    elif cmd == "village": pieces()
    elif cmd == "gone":
        import region
        new = pickle.load(open(WORK / "since.pkl", "rb")) if (WORK / "since.pkl").exists() else {}; B = [b for k in sorted(cells_ or region.candidates()) for b in pickle.load(open(WORK / "cells" / f"{k[0]}_{k[1]}.pkl", "rb"))["bld"]]; big = {}
        for b in B:
            i = b["tags"].get("of", b["id"])
            if b["src"] != "map" and i not in new and b["poly"].area > 70 and b["eave"] - b["zb"] > 2.4 and (i not in big or b["poly"].area > big[i]["poly"].area): big[i] = b       # the largest piece speaks for a building
        with Pool(4) as p: R = p.map(stands, [(b["poly"], b["eave"] - b["zb"], LE.get(i, {})) for i, b in big.items()], 16)
        f = WORK / "gone.pkl"; G = pickle.load(open(f, "rb")) if f.exists() else {}; n = 0
        for (i, b), r in zip(big.items(), R):
            if not r: continue
            E, V = r; old, now, same = max([E.get(y, -9) for y in OLD]), max([E.get(y, 9) for y in NEW]), max([V[(p, q)] for p, q in V if p in OLD and q in NEW] or [1])
            if old > 3.7 and now < 2 and same < .1: G[i] = shapely.union_all([c["poly"] for c in B if c["tags"].get("of", c["id"]) == i]); n += 1; print(i[:8], b["tags"].get("name") or b["tags"].get("building"), [round(v) for v in G[i].centroid.coords[0]], round(G[i].area), "m2; edges before and now", round(old, 1), round(now, 1), "likeness", round(same, 2))
        pickle.dump(G, open(f, "wb")); print(len(big), "buildings,", n, "of them gone", f"{time.time() - t:.0f}s")
    elif cmd == "read":
        import region
        (WORK / "young").mkdir(exist_ok=True); K = sorted(cells_ or region.candidates()); todo = [(k, b) for k in K for b in missing(k)]
        with Pool(4) as p: R = p.map(job, [(b["poly"], LE.get(b["id"], {}), YEARS[3:]) for _, b in todo], 4)
        out = {k: {} for k in K}; n = dict(read=0, map=0, kind=0)
        for (k, b), r in zip(todo, R):
            tags = b["tags"]; said = float(tags.get("height") or 0); usual = b["eave"] - b["zb"]
            if said > 2.4 and abs(said * 10 - round(said * 10)) < 1e-3: h, how = said, "map"       # a round number was written by a person; the others are a guess from satellite pictures
            elif r and not (r[0] < 3.2 and r[2] < .1 and b["poly"].area > 200): h, how = r[0], "read"
            else: h, how = max(said, usual), "kind"
            n[how] += 1; out[k][b["id"]] = (b["poly"], tags, r, h)
            if b["poly"].area > 900: print(k, (tags.get("name") or "-")[:34], round(b["poly"].area), "m2; map", said or "-", "read", r and np.round(r, 2).tolist(), "->", round(h, 1), how)
        for k, v in out.items():
            f = WORK / "young" / f"{k[0]}_{k[1]}.pkl"; before = pickle.load(open(f, "rb")) if f.exists() else {}; pickle.dump(before | v, open(f, "wb"))       # a block built since the last reading no longer shows them as missing
        print(len(todo), "buildings; height", n, f"{time.time() - t:.0f}s")
    elif cmd == "test":
        J, H = [], []
        for b in buildings(cells_):
            if b["T"] is None or b["poly"].area < 150 or len(b["T"]["parts"]) > 2: continue
            r, kind, e, sl, _ = b["T"]["parts"][0]; J.append((b["poly"], LE.get(b["id"], {}), YEARS[3:])); H.append((e, 0, sl, b["poly"].area))
        for k in cells_ or []:        # and the larger pieces of large buildings
            for b in pickle.load(open(WORK / "cells" / f"{k[0]}_{k[1]}.pkl", "rb"))["bld"]:
                if "of" in b["tags"] and b["poly"].area > 250 and b["eave"] - b["zb"] > 3: J.append((b["poly"], LE.get(b["tags"]["of"], {}), YEARS[3:])); H.append((b["eave"] - b["zb"], 1, 0, b["poly"].area))
        with Pool(4) as p: R = p.map(job, J, 8)
        k = [i for i, r in enumerate(R) if r]; r = np.array([R[i] for i in k]); h = np.array([H[i][0] for i in k]); d = r[:, 0] - h; print(len(J), "buildings", len(k), "read", f"{time.time() - t:.0f}s"); np.savez(WORK / "young_test.npz", r=r, h=h, kind=np.array([H[i][1] for i in k]), area=np.array([H[i][3] for i in k]))
        for lo, hi in ((0, .05), (.05, .1), (.1, .2), (.2, .4), (.4, 9)): m = (r[:, 2] >= lo) & (r[:, 2] < hi); print(f"margin {lo}-{hi}: {m.sum()} buildings, |error| percentiles", np.percentile(np.abs(d[m]), [25, 50, 75, 90]).round(1) if m.any() else "", "bias", np.median(d[m]).round(2) if m.any() else "")
