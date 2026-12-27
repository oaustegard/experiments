"""Wall colours from photographs taken at an angle: where the camera stood, and what each wall looks like from there.

The buildings are known in three dimensions, so a photograph of them fixes its own camera: a few corners picked by hand (work/oblique/NAME.json) give a first position,
and the roof lines of all the buildings in view, laid on the edges of the picture, give the exact one. The pictures are crops, so the centre of the lens is unknown as well."""
import json, pickle, sys, time
import cv2, numpy as np
from scipy.optimize import least_squares
from photos import *
HERE = WORK / "oblique"
def rot(yaw, pitch, roll):
    """Rows: right, down, forward. yaw 0 looks north and grows to the east, pitch is positive downwards."""
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    f = np.array([sy * cp, cy * cp, -sp]); r = np.array([cy, -sy, 0.]); d = np.cross(f, r); return np.stack([cr * r + sr * d, -sr * r + cr * d, f])
class Cam:
    """p: x, y, z, yaw, pitch, roll, log focal length, centre u and v, k1 (lens distortion)."""
    def __init__(s, p, size): s.p = np.asarray(p, float); s.w, s.h = size; s.R = rot(*s.p[3:6]); s.f = np.exp(s.p[6])
    def __call__(s, X):
        q = (np.asarray(X, float) - s.p[:3]) @ s.R.T; z = np.maximum(q[..., 2], 1e-3); u, v = q[..., 0] / z, q[..., 1] / z; k = 1 + s.p[9] * (u * u + v * v); return np.stack([s.p[7] + s.f * k * u, s.p[8] + s.f * k * v, q[..., 2]], -1)
def first(P, uv, size, eye, yaw, pitch=.35, f=None, far=80.):
    """The camera from corners picked by hand and a rough idea of where it stood (eye, give or take `far` metres) and which way it looked."""
    P, uv = np.asarray(P, float), np.asarray(uv, float); w, h = size; q0 = np.array([*eye, yaw, pitch, 0, np.log(f or 1.2 * w), w / 2, h / 2]); sg = np.array([far, far, far, .3, .3, .04, .4, .06 * w, .06 * h])
    def e(q): p = np.zeros(10); p[:9] = q; return np.concatenate([((Cam(p, size)(P)[:, :2] - uv) / 12).ravel(), (q - q0) / sg])
    a = least_squares(e, q0, x_scale=sg, max_nfev=400); a = least_squares(e, a.x, loss="soft_l1", x_scale=sg, max_nfev=400); p = np.zeros(10); p[:9] = a.x; return Cam(p, size)
from numba import njit, prange
PICS = RAW / "oblique"      # NAME_aerial_crop.jpg; the pictures stay out of the repository
def picture(n): return cv2.imread(str(PICS / f"{n}_aerial_crop.jpg"))
def scene(cam, far=2600.):
    """The buildings the camera may see, and the heights of everything that can stand in the way (buildings and trees, two values to a metre)."""
    import cells; u = np.linspace(0, cam.w, 9); g = 262.; P = [cam.p[:3]]
    for a in u:
        for b in np.linspace(0, cam.h, 9):
            d = np.array([(a - cam.p[7]) / cam.f, (b - cam.p[8]) / cam.f, 1.]) @ cam.R; t = (cam.p[2] - g) / max(-d[2], 1e-6); t = min(t, far / np.linalg.norm(d)); P.append(cam.p[:3] + t * d)
    P = np.array(P)[1:, :2]; hull = shapely.MultiPoint(P).convex_hull.buffer(60); x0, y0, x1, y1 = hull.bounds; B = []; seen = []
    for i in range(int(x0 // C), int(x1 // C) + 1):
        for j in range(int(y0 // C), int(y1 // C) + 1):
            f = WORK / "cells" / f"{i}_{j}.pkl"
            if f.exists() and hull.intersects(shapely.box(i * C, j * C, i * C + C, j * C + C)): seen.append((i, j)); B += [b for b in pickle.load(open(f, "rb"))["bld"] if hull.intersects(b["poly"])]
    w = tuple(int(v) for v in (np.floor(x0 / 10) * 10, np.floor(y0 / 10) * 10, np.ceil(x1 / 10) * 10, np.ceil(y1 / 10) * 10)); import grid
    c = cells.fill(cells.raw("dtm", w)); c = np.repeat(np.repeat(c, 2, 0), 2, 1) + np.nan_to_num(np.maximum(cells.raw("dom", w), np.nan_to_num(cells.raw("rof", w)))); return B, grid.Grid(c.astype("f4"), w, .5), seen
@njit(parallel=True, cache=True)
def clear(X, eye, a, x0, y1, near, over, top=400.):
    """Whether nothing stands between each point and the camera: the sight line is followed over the height map, from `near` metres off the point, until it is above everything."""
    H, W = a.shape; out = np.zeros(len(X), "b1")
    for n in prange(len(X)):
        d = eye - X[n]; h = np.hypot(d[0], d[1]); d = d / max(h, 1e-6); t = near; ok = True
        while True:
            x, y, z = X[n, 0] + d[0] * t, X[n, 1] + d[1] * t, X[n, 2] + d[2] * t
            if z > top or t > h: break
            r, c = int((y1 - y) * 2), int((x - x0) * 2)
            if 0 <= r < H and 0 <= c < W and a[r, c] > z + over: ok = False; break
            t += .5
        out[n] = ok
    return out
def ridge(B, step=1.):
    """Points along the upper edges of the walls, with the direction of the edge and the wall's outward side."""
    P, T, N = [], [], []
    for b in B:
        w = b["walls"]; L = np.hypot(w[:, 2] - w[:, 0], w[:, 3] - w[:, 1])
        for q, l in zip(w, L):
            if l < 2.5 or max(q[4], q[5]) - b["zb"] < 2.5: continue
            t = np.arange(.6, l - .5, step) / l; a, e = q[[0, 1, 4]], q[[2, 3, 5]]; P.append(a + np.outer(t, e - a)); d = (e - a) / np.linalg.norm(e - a); T.append(np.repeat(d[None], len(t), 0)); N.append(np.repeat(np.array([[d[1], -d[0], 0]]), len(t), 0))
    return np.concatenate(P).astype(float), np.concatenate(T).astype(float), np.concatenate(N).astype(float)
@njit(parallel=True, cache=True)
def nearest(gx, gy, uv, nn, R):
    """For each projected point the strongest edge across it within R pixels, a nearer one preferred: signed distance and strength."""
    H, W = gx.shape; d = np.zeros(len(uv)); s = np.zeros(len(uv))
    for i in prange(len(uv)):
        best = 0.
        for k in range(-int(R), int(R) + 1):
            c, r = int(uv[i, 0] + k * nn[i, 0]), int(uv[i, 1] + k * nn[i, 1])
            if 0 <= r < H and 0 <= c < W:
                g = abs(gx[r, c] * nn[i, 0] + gy[r, c] * nn[i, 1]) * (1 - .5 * (k / (R + 1)) ** 2)
                if g > best: best = g; d[i] = k; s[i] = g
    return d, s
def side(B):       # which way round the outlines run: +1 when the outside is on the right of a wall
    b = max(B, key=lambda b: b["poly"].area); w = b["walls"][0]; m = (w[:2] + w[2:4]) / 2; d = (w[2:4] - w[:2]) / np.hypot(*(w[2:4] - w[:2])); return 1 if not b["poly"].contains(shapely.Point(m + .3 * np.array([d[1], -d[0]]))) else -1
def refine(cam, im, S, rounds=((40, 3), (28, 3), (16, 4), (8, 5)), say=True, lens=1., pins=None):
    """lens: how freely the focal length, the centre and the distortion may move; pins: corners picked by hand (metres, pixels), which hold the camera when the roof lines are few."""
    B, G_, _ = S; P, T, N = ridge(B); g = cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype("f4"), (0, 0), 1.6); g = np.log(g + 12); gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=.125), cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=.125); p0 = cam.p.copy(); size = (cam.w, cam.h)
    sc = np.array([30, 30, 30, .02, .02, .02, .02, 40, 40, .05]); see = None
    for R, n in rounds:
        for _ in range(n):
            q = cam(P); inside = (q[:, 2] > 50) & (q[:, 0] > 5) & (q[:, 0] < cam.w - 5) & (q[:, 1] > 5) & (q[:, 1] < cam.h - 5); k = np.nonzero(inside)[0]; k = k[clear(P[k] + [0, 0, .4], cam.p[:3], G_.a, G_.box[0], G_.box[3], 1.5, .8)]; q = q[k]
            e = cam(P[k] + T[k] * .5) - q; e = e[:, :2]; l = np.hypot(*e.T); ok = l > .8; k, q, e, l = k[ok], q[ok], e[ok], l[ok]; nn = np.c_[-e[:, 1], e[:, 0]] / l[:, None]; d, s = nearest(gx, gy, q[:, :2], nn, R); ok = s > .035; k, q, nn, d, s = k[ok], q[ok], nn[ok], d[ok], s[ok]; to = q[:, :2] + d[:, None] * nn; w = np.minimum(s / .12, 1); z = np.sqrt(np.clip(cam(P[k])[:, 2] / 800, .5, 3))
            def f(x): return np.concatenate([((Cam(x, size)(P[k])[:, :2] - to) * nn).sum(1) * w * z / 2, (x - p0)[5:6] / .005, (x - p0)[7:9] / (.01 * lens * cam.w), [(x[6] - p0[6]) / (.02 * lens), (x[9] - p0[9]) / (.02 * lens)]] + ([] if pins is None else [((Cam(x, size)(pins[0])[:, :2] - pins[1]) / (.004 * cam.w)).ravel()]))
            a = least_squares(f, cam.p, x_scale=sc, loss="cauchy", max_nfev=25); cam = Cam(a.x, size)
        r = np.abs(((cam(P[k])[:, :2] - to) * nn).sum(1)); 
        if say: print(f"search {R:2d} px: {len(k)} points, off by {np.percentile(r, [25, 50, 75]).round(1)} px; within 3 px {np.mean(r < 3):.0%}", cam.p.round(3).tolist(), flush=True)
    return cam
def scaled(cam, k): p = cam.p.copy(); p[6] += np.log(k); p[7:9] *= k; return Cam(p, (int(cam.w * k), int(cam.h * k)))
@njit(parallel=True, cache=True)
def along(P, T, p, R, gx, gy, off):
    """Mean strength of the picture's edges under the projected roof lines, counting only edges that run the same way; off moves the lines sideways by so many pixels."""
    H, W = gx.shape; f = np.exp(p[6]); s = np.zeros(len(P))
    for i in prange(len(P)):
        a = np.zeros(4)
        for e in range(2):
            x, y, z = P[i, 0] + e * .5 * T[i, 0] - p[0], P[i, 1] + e * .5 * T[i, 1] - p[1], P[i, 2] + e * .5 * T[i, 2] - p[2]; c = R[2, 0] * x + R[2, 1] * y + R[2, 2] * z
            if c < 20: break
            u, v = (R[0, 0] * x + R[0, 1] * y + R[0, 2] * z) / c, (R[1, 0] * x + R[1, 1] * y + R[1, 2] * z) / c; k = 1 + p[9] * (u * u + v * v); a[2 * e], a[2 * e + 1] = p[7] + f * k * u, p[8] + f * k * v
        else:
            du, dv = a[2] - a[0], a[3] - a[1]; l = np.sqrt(du * du + dv * dv)
            if l < 1e-6: continue
            nu, nv = -dv / l, du / l; c, r = int(a[0] + off * nu), int(a[1] + off * nv)
            if 0 <= r < H and 0 <= c < W: s[i] = abs(gx[r, c] * nu + gy[r, c] * nv)
    return s.mean()
def slopes(im, k, blur):
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY); g = cv2.resize(g, None, fx=k, fy=k, interpolation=cv2.INTER_AREA).astype("f4"); g = cv2.GaussianBlur(g, (0, 0), blur); g = np.log(g + 12); gx, gy = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=.125), cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=.125); m = cv2.GaussianBlur(np.hypot(gx, gy), (0, 0), 14); return gx / (m + .01), gy / (m + .01)
def seen(cam, S, step=1.5, least=3.):
    """Points of the roof lines in the picture, only where a metre is at least `least` pixels."""
    B, G_, _ = S; P, T, N = ridge(B, step); q = cam(P); q[q[:, 2] > cam.f / least, 2] = -1; k = np.nonzero((q[:, 2] > 50) & (q[:, 0] > -.03 * cam.w) & (q[:, 0] < 1.03 * cam.w) & (q[:, 1] > -.03 * cam.h) & (q[:, 1] < 1.03 * cam.h))[0]; k = k[clear(P[k] + [0, 0, .4], cam.p[:3], G_.a, G_.box[0], G_.box[3], 1.5, .8)]; return P[k], T[k]
def score(cam, im, S):
    """How sharply the edges of the picture peak under the roof lines: strength there against the strength 10 to 20 pixels beside them."""
    P, T = seen(cam, S); gx, gy = slopes(im, 1., 1.2); v = [along(P, T, cam.p, cam.R, gx, gy, float(o)) for o in range(-20, 21)]; return len(P), round(float(np.mean(v[19:22]) / np.mean(v[:11] + v[-10:])), 2)
def settle(cam, im, S, pins, sure=14., most=9000, say=True, seed=0):
    """From the camera of the hand-picked corners to the exact one: cameras that explain the corners about as well are drawn at random, those whose roof lines lie on edges breed the next ones, on ever sharper pictures."""
    size = (cam.w, cam.h); rng = np.random.default_rng(seed); p0 = cam.p.copy(); X, uv = pins; sg = np.array([60, 60, 60, .3, .3, .03, .25, .05 * cam.w, .05 * cam.h, .04]); big = np.array([30, 30, 30, .02, .02, .02, .02, 40, 40, .05])
    def f(p): return np.concatenate([((Cam(p, size)(X)[:, :2] - uv) / sure).ravel(), (p - p0) / sg])
    J = np.stack([(f(p0 + h) - f(p0 - h)) / (2 * h.sum()) for h in np.diag(big * 1e-3)], 1); V = np.linalg.inv(J.T @ J); mean = p0.copy()
    for k, blur, turns, grow in ((.25, 2., 40, 1.), (.25, 1., 25, .5), (.5, 1., 25, .35), (1., 1.2, 25, .25)):
        gx, gy = slopes(im, k, blur); P, T = seen(Cam(mean, size), S)
        if len(P) > most: q = rng.choice(len(P), most, replace=False); P, T = P[q], T[q]
        def value(p): c = scaled(Cam(p, size), k); r = f(p); return along(P, T, c.p, c.R, gx, gy, 0.) - .002 * np.log1p(r * r).sum() / 2
        A = V * grow ** 2; best = value(mean); n = 48; top = 12; w = np.log(top + .5) - np.log(np.arange(1, top + 1)); w /= w.sum(); d = np.sqrt(np.diag(A)); Cn = A / np.outer(d, d); wide = 1.
        for t in range(turns):
            L = np.linalg.cholesky(Cn + 1e-9 * np.eye(10)); Z = rng.standard_normal((n, 10)) @ L.T * d * wide + mean; Z[0] = mean; v = np.array([value(z) for z in Z]); o = np.argsort(-v)[:top]; new = w @ Z[o]; D = (Z[o] - mean) / d / wide; Cn = .7 * Cn + .3 * (D.T * w) @ D; e = np.sqrt(np.diag(Cn)); Cn = Cn / np.outer(e, e); d = d * np.clip(e, .8, 1.25); mean = new if value(new) > v[o[0]] else Z[o[0]]
        if say: print(f" at 1/{1 / k:.0f}, blur {blur}: {len(P)} points, edges {best:.3f} -> {value(mean):.3f}", mean.round(3).tolist(), flush=True)
    return Cam(mean, size)
def draw(cam, im, S, out, box=None, k=1.):
    """The model's roof lines over the picture."""
    B, G_, _ = S; P, T, N = ridge(B, .4); q = cam(P); ok = (q[:, 2] > 50) & (q[:, 0] > 0) & (q[:, 0] < cam.w) & (q[:, 1] > 0) & (q[:, 1] < cam.h); i = np.nonzero(ok)[0]; i = i[clear(P[i] + [0, 0, .4], cam.p[:3], G_.a, G_.box[0], G_.box[3], 1.5, .8)]; a = im.copy()
    for u, v, _ in q[i]: cv2.circle(a, (int(u), int(v)), 1, (0, 0, 255), -1)
    if box: a = a[box[1]:box[3], box[0]:box[2]]
    cv2.imwrite(str(out), cv2.resize(a, None, fx=k, fy=k, interpolation=cv2.INTER_AREA))
def names(): return sorted(f.name[:-8] for f in HERE.glob("*.fit.npy"))
def look_at(n, least=3.5, far=1700.):
    """What picture n shows of every building: the surfaces on each wall and the colour of each roof, in the form walls.py stores them."""
    from walls import kinds, look
    im = picture(n); cam = Cam(np.load(HERE / f"{n}.fit.npy"), (im.shape[1], im.shape[0])); S = scene(cam, far); B, G_, _ = S; turn = side(B); eye = cam.p[:3]; small = cv2.GaussianBlur(im, (0, 0), .7)[..., ::-1]; out = {}; rng = np.random.default_rng(1); y = "2023-" + n
    clear_ = lambda X, near: clear(X.astype(float), eye, G_.a, G_.box[0], G_.box[3], near, .3)
    inside = lambda q: (q[:, 0] > 4) & (q[:, 0] < cam.w - 5) & (q[:, 1] > 4) & (q[:, 1] < cam.h - 5) & (q[:, 2] > 20) & (cam.f / np.maximum(q[:, 2], 1) > least)
    read = lambda q: small[q[:, 1].astype(int), q[:, 0].astype(int)]
    for b in B:
        i = b["tags"].get("of", b["id"].split("#")[0] if "#" in b["id"] else b["id"]); c = np.array(b["poly"].centroid.coords[0]); q = cam(np.array([[*c, b["eave"]]]))[0]
        if q[2] < 20 or cam.f / q[2] < least * .9 or not (-300 < q[0] < cam.w + 300 and -300 < q[1] < cam.h + 300): continue
        r = out.setdefault(b["id"], dict(of=i, T=None, walls=[], roofs=[]))
        for s_, w in enumerate(b["walls"]):
            d = w[2:4] - w[:2]; L = float(np.hypot(*d))
            if L < 1.6: continue
            d = d / L; nn = np.array([d[1], -d[0]]) * turn; v = eye[:2] - (w[:2] + w[2:4]) / 2; cos = float(nn @ v) / np.linalg.norm(eye - [*((w[:2] + w[2:4]) / 2), b["eave"]])
            if cos < .16: continue
            t = np.arange(.5, L - .4, .35); lo = b["zb"] + .8; hi = max(w[4], w[5]) - .45; z = np.arange(lo, hi, .35)
            if len(t) < 2 or len(z) < 3: continue
            TT, ZZ = np.meshgrid(t, z); top = w[4] + (w[5] - w[4]) * TT / L; m = (ZZ < top - .45).ravel(); X = np.column_stack([w[0] + d[0] * TT.ravel(), w[1] + d[1] * TT.ravel(), ZZ.ravel()])[m]
            if len(X) > 9000: X = X[rng.choice(len(X), 9000, replace=False)]
            q = cam(X); k = inside(q); X, q = X[k], q[k]
            if len(X) < 25: continue
            k = clear_(X, 1.5); X, q = X[k], q[k]
            if len(X) < 25: continue
            c_ = read(q); mid = np.median(X[:, 2]); r["walls"].append((y, 0, s_, nn, cos, float(b["eave"] - b["zb"]), kinds(c_), kinds(c_[X[:, 2] > mid]), kinds(c_[X[:, 2] <= mid]), np.full(3, -9.), np.full(3, -9.)))
        V, F = b["v"].astype(float), b["f"]; a = V[F[:, 1]] - V[F[:, 0]]; e = V[F[:, 2]] - V[F[:, 0]]; nr = np.cross(a, e); ar = np.linalg.norm(nr, axis=1) / 2
        if ar.sum() > 12:
            k = rng.choice(len(F), 1200, p=ar / ar.sum()); u = np.sqrt(rng.random(1200)); g = rng.random(1200); X = V[F[k, 0]] + a[k] * (u * (1 - g))[:, None] + e[k] * (u * g)[:, None]; q = cam(X); m = inside(q); X, q = X[m], q[m]
            if len(X) > 60:
                m = clear_(X + [0, 0, .3], 1.); q = q[m]
                if len(q) > 60 and (v := look(read(q), True)) is not None: r["roofs"].append((y, 0, v))
    return y, {i: r for i, r in out.items() if r["walls"] or r["roofs"]}
if __name__ == "__main__":
    for n in sys.argv[2:] or names():
        t = time.time(); y, R = look_at(n); (WORK / "walls_oblique").mkdir(exist_ok=True); pickle.dump((y, R), open(WORK / "walls_oblique" / f"{n}.pkl", "wb")); print(n, len(R), "buildings and pieces,", sum(bool(r["walls"]) for r in R.values()), "with a wall,", sum(len(r["walls"]) for r in R.values()), f"walls, {sum(bool(r['roofs']) for r in R.values())} roofs, {time.time() - t:.0f}s", flush=True)
