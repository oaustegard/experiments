"""Colours of the walls and roofs, read from the photographs.

  python3 walls.py read [I,J ...]    work/walls/I_J.pkl: the edges of each roof moved onto those in the pictures, and the colour of every wall that a picture shows
  python3 walls.py solve             work/colours.pkl: one colour for the walls and one for the roof of each building, and how well they are known

Needs shapes.py trace, photos.py fetch and lean.py first. In a picture that leans by L metres for each metre of height, a wall that faces the aircraft lies between its foot and
the edge of the roof, a strip as wide as height times lean less the overhang of the eaves: often a metre, 15 pixels. Each year was flown along other lines, so other walls
show. A wall in the sun and one in shade give different colours in the picture; solve finds what light each year sent to each direction from the houses that were seen from several."""
import pickle, sys, time
from multiprocessing import Pool
import cv2, numpy as np, shapely
from numba import njit
from photos import *
from lean import slopes
import shapes
from shapes import rot
OVER = .4
SHARE, BRIGHT, PART, CAP = 1.2, .3, (.3, .8), 3.
def lin(a): a = np.asarray(a, "f4") / 255; return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def edges(T): return T["E"] if "E" in T else shapes.edges(T)
def outline(b, H):
    """A building that shapes.py could not put together from simple roofs, a big one as a rule: each side of its outline, with the height of the roof just behind it. None where the survey shows no roof."""
    g = shapely.geometry.polygon.orient(b["poly"].simplify(.4)); E = []
    for n, (a, c) in enumerate(zip(np.array(g.exterior.coords)[:-1], np.array(g.exterior.coords)[1:])):
        L = np.hypot(*(c - a))
        if L < 3: continue
        u = (c - a) / L; out = np.array([u[1], -u[0]]); m = max(2, int(L / .25)); p = a + u * ((np.arange(m) + .5) / m * L)[:, None]; h = np.nanmedian([H.at(*(p - out * d).T) for d in (.8, 1.4, 2.)], 0); h = cv2.medianBlur(h.astype("f4").reshape(1, -1), 5).ravel() if len(h) > 5 else h
        for q in np.array_split(np.arange(m), max(1, round(L / 12))):       # long sides in pieces, each with its own height
            if np.median(h[q]) > 2.6 and np.ptp(np.percentile(h[q], [10, 90])) < 1.5: E.append((p[q], np.full(len(q), float(np.median(h[q]))), out, 0, n))
    if not E: return None
    tops = []
    for c in b.get("cut", [g]):
        x0, y0, x1, y1 = c.bounds; st = max(.4, np.sqrt(c.area) / 30); X, Y = np.meshgrid(np.arange(x0, x1, st), np.arange(y0, y1, st)); m = shapely.contains_xy(c.buffer(-.8), X, Y); q = np.column_stack([X[m], Y[m]]); hh = H.at(*q.T) if len(q) else np.zeros(0); ok = hh > 2.2; tops.append((q[ok], hh[ok]))
    return dict(E=E, tops=tops)
def patches(b, fits, E):
    """For each year the picture around a building, its slopes and the lean there."""
    P = np.vstack([e[0] for e in E]); top = max(e[1].max() for e in E); m = 4 + .6 * top; out = {}
    for y, f in fits.items():
        if not np.isfinite(f[0]): continue
        q = Patch(y, (*(P.min(0) - m), *(P.max(0) + m)))
        if q.ok: out[y] = (q, slopes(q.a), f[:2].astype(float), f[2:4].astype(float))
    return out
@njit(cache=True)
def sums(gx, gy, P, N, V, first, D):
    """Mean strength of the edges of a picture across each line at every offset: P are the points in pixels, N the way across, V the pixels one metre outward, first where each line begins."""
    out = np.zeros((len(first) - 1, len(D)), "f4"); H, W = gx.shape
    for e in range(len(first) - 1):
        for d in range(len(D)):
            s = 0.
            for i in range(first[e], first[e + 1]):
                x, y = P[i, 0] + D[d] * V[i, 0], P[i, 1] + D[d] * V[i, 1]; x = min(max(x, 0.), W - 1.01); y = min(max(y, 0.), H - 1.01); u, v = int(x), int(y); a, c = x - u, y - v
                f = lambda g: (g[v, u] * (1 - a) + g[v, u + 1] * a) * (1 - c) + (g[v + 1, u] * (1 - a) + g[v + 1, u + 1] * a) * c
                s += abs(f(gx) * N[i, 0] + f(gy) * N[i, 1])
            out[e, d] = s / max(first[e + 1] - first[e], 1)
    return out
def fit_outline(T, Q):
    """The same for a building that has only the map's outline, which may be off by two metres: first one shift for all pictures, then a small one for each picture, then every side by itself."""
    E = T["E"]; D = np.arange(-1.6, 1.61, .1); G = np.array([(x, y) for x in np.arange(-2., 2.01, .2) for y in np.arange(-2., 2.01, .2)]); one = np.zeros(1); off = {}
    size = np.array([len(e[0]) for e in E]); first = np.concatenate([[0], np.cumsum(size)]); P, h, n = np.vstack([e[0] for e in E]), np.concatenate([e[1] for e in E]), np.repeat([e[2] for e in E], size, 0); k = np.unique(np.linspace(0, len(P) - 1, 1200).astype(int)); zero = np.zeros((len(k), 2)); whole = np.array([0, len(k)]); S = {}
    def place(y): q, g, L, b = Q[y]; N = n @ np.linalg.inv(q.M); return q, g, P + h[:, None] * L + b, N / np.hypot(*N.T)[:, None]
    for y in Q:
        q, g, base, N = place(y); A = (q.px(np.eye(2) + base[0]) - q.px(base[:1])) / 2; u0 = q.px(base)[k] / 2; S[y] = np.array([sums(*g, u0 + o @ A, N[k], zero, whole, one)[0, 0] for o in G])
    t = np.mean([(v - v.mean()) / (v.std() + 1e-4) for v in S.values()], 0) - .35 * np.hypot(*G.T); o0 = G[t.argmax()]; F = 0
    for y in Q:
        near_ = np.hypot(*(G - o0).T); m = near_ < .65; off[y] = G[m][(S[y][m] * (1 - .15 * near_[m])).argmax()]
        q, g, base, N = place(y); A = (q.px(np.eye(2) + base[0]) - q.px(base[:1])) / 2; v = sums(*g, q.px(base) / 2 + off[y] @ A, N, n @ A, first, D); lean = np.array([-float(e[2] @ Q[y][2]) for e in E]); F = F + (v - v.mean(1, keepdims=True)) / (v.std(1, keepdims=True) + 1e-4)
    F = F / max(len(Q), 1) - .45 * np.abs(D) ** 1.5; j = F.argmax(1); d = np.where(F[np.arange(len(E)), j] > .5, D[j], 0.); return T | dict(E=[(p + e * d_, *r, e, *z) for (p, *r, e, _, i), d_ in zip(E, d) for z in ((0, i),)]), off, {("side", i): float(v) for i, v in enumerate(d)}
def settle(T, Q, turns=2):
    """Moves the free edges of the roof to where the pictures show them; each picture may be off by a few decimetres of its own."""
    if "E" in T: return fit_outline(T, Q)
    off = {y: np.zeros(2) for y in Q}; D = np.arange(-1., 1.01, .1); G = np.array([(x, y) for x in np.arange(-.6, .61, .2) for y in np.arange(-.6, .61, .2)]); moved = {}
    for turn in range(turns):
        E = edges(T); P, h = np.vstack([e[0] for e in E]), np.concatenate([e[1] for e in E]); size = np.array([len(e[0]) for e in E]); first = np.concatenate([[0], np.cumsum(size)]); n = np.repeat([e[2] for e in E], size, 0); F = 0
        for y, (q, g, L, b) in Q.items():
            N = n @ np.linalg.inv(q.M); N /= np.hypot(*N.T)[:, None]; base = P + h[:, None] * L + b; best = (-1, None); A = (q.px(np.eye(2) + base[0]) - q.px(base[:1])) / 2; u0 = q.px(base) / 2; zero = np.zeros((len(P), 2)); one = np.zeros(1)
            for o in G:
                s = (sums(*g, u0 + o @ A, N, zero, first, one)[:, 0] * size).sum() / size.sum() * (1 - .12 * np.hypot(*o))
                if s > best[0]: best = (s, o)
            off[y] = best[1]; v = sums(*g, u0 + best[1] @ A, N, n @ A, first, D); F = F + (v - v.mean(1, keepdims=True)) / (v.std(1, keepdims=True) + 1e-4)
        F = F / max(len(Q), 1) - .5 * np.abs(D) ** 1.5; parts = [list(p) for p in T["parts"]]
        for (p, _, _, k, s), f in zip(E, F):
            i = int(np.argmax(f)); d = float(D[i]) if f[i] > .4 else 0.; moved[k, s] = moved.get((k, s), 0) + d; r = list(parts[k][0]); r[s] += d if s > 1 else -d
            if r[2] - r[0] > 1 and r[3] - r[1] > 1: parts[k][0] = tuple(r)
        T = T | dict(parts=[tuple(p) for p in parts])
    return T, off, moved
def read_one(b, fits):
    T = b["T"]; E = edges(T); Q = patches(b, fits, E)
    if not Q: return None
    T, off, moved = settle(T, Q); E = edges(T); walls, roofs = [], []
    for y, (q, g, L, bb) in Q.items():
        bb = bb + off[y]; A = q.a
        for p, h, n, k, s in E:
            lean = -float(n @ L)
            if lean < .05: continue
            top = h - OVER / lean; Zs = np.arange(.7, max(top.max(), .7), max(.06 / lean, .12))
            if len(Zs) < 2: continue
            w = p - n * OVER; pts = w[None] + Zs[:, None, None] * L + bb; see = Zs[:, None] < top[None] - .12 / lean; see[:, :1] = see[:, -1:] = False
            if see.sum() < 25: continue
            v = q.read(pts)[see]; z = np.broadcast_to(Zs[:, None], see.shape)[see]; out = q.read(p - n * (OVER - .5) + bb), q.read(p - n * (OVER - 1.1) + bb), q.read(p - n * .5 + h[:, None] * L + bb), q.read(p - n * 1.1 + h[:, None] * L + bb); mid = np.median(z)
            walls.append((y, k, s, n, lean, float(h.mean()), kinds(v), kinds(v[z > mid]), kinds(v[z <= mid]), np.log(np.median(lin(np.vstack(out[:2])), 0) + .004), np.log(np.median(lin(np.vstack(out[2:])), 0) + .004)))
        if "E" in T:
            roofs += [(y, k, look(q.read(xy + h[:, None] * L + bb).reshape(-1, 3), True)) for k, (xy, h) in enumerate(T["tops"]) if len(xy) > 20]
            continue
        # the roof: each part shifted by its own height
        R = rot(T["th"])
        for k, (r, kind, e, sl, _) in enumerate(T["parts"][:3]):
            nx, ny = max(3, int((r[2] - r[0]) / .3)), max(3, int((r[3] - r[1]) / .3)); U, V = np.meshgrid(np.linspace(r[0] + .4, r[2] - .4, min(nx, 60)), np.linspace(r[1] + .4, r[3] - .4, min(ny, 60))); import homes; hh = e + sl * homes.lift(kind, r, U, V); xy = np.stack([U, V], -1) @ R + T["o"]; roofs.append((y, k, look(q.read(xy + hh[..., None] * L + bb).reshape(-1, 3), True)))
    return dict(T=None if "E" in T else T, off=off, moved=moved, walls=walls, roofs=roofs)
def kinds(v, k=3):
    """The surfaces seen in a strip: up to three groups of like pixels, each with its colour (logarithm of linear light), its share of the strip and whether it is green. A wall comes mixed with windows, branches and shadows."""
    if len(v) < 12: return None
    v = v[:: max(1, len(v) // 1500)]; c = np.log(lin(v) + .004); g = c.mean(1); m = c[np.argsort(g)[[int(len(g) * t) for t in (.15, .5, .85)]]]
    for _ in range(7): w = ((c[:, None] - m) ** 2).sum(2).argmin(1); m = np.array([c[w == j].mean(0) if (w == j).any() else m[j] for j in range(k)])
    w = ((c[:, None] - m) ** 2).sum(2).argmin(1); return [(*np.median(c[w == j], 0), float((w == j).mean()), bool(m[j][1] - m[j][0] > .08 and m[j][1] - m[j][2] > .14)) for j in range(k) if (w == j).mean() > .08], len(v)
def look(v, roof=False):
    """The colour of a surface from its pixels, in linear light: leaves, branches, windows and shadows put aside. With the number of pixels, the share that was kept and the spread."""
    if len(v) < 12: return None
    c = lin(v); g = c @ np.array([.3, .5, .2]); green = (c[:, 1] > c[:, 0] * 1.08) & (c[:, 1] > c[:, 2] * 1.15); lo, hi = np.percentile(g, [45, 92]); m = (g >= lo) & (g <= hi) & ~green
    if m.sum() < 6: return None
    return (*np.median(c[m], 0), len(v), float(1 - green.mean()), float(np.log(np.percentile(g[m], 80) / max(np.percentile(g[m], 20), 1e-4) + 1e-4)))
def plain(B):
    """Gives the buildings of a block that have no traced body their outline to go by."""
    import cells, grid
    i, j = map(int, B[0]["cell"].split("_")); w = (i * C - 80, j * C - 80, i * C + C + 80, j * C + C + 80); H = grid.Grid(cells.roofed(w), w, .5)
    for b in B:
        if b["T"] is None and b["poly"].area > 60 and b["tags"].get("building") not in ("roof", "carport"): b["T"] = outline(b, H)
    return B
def group(a):
    cv2.setNumThreads(1); B, fits = a; t = time.time(); out = [(b["id"], read_one(b, f)) for b, f in zip(B, fits)]; return out, time.time() - t
def read(cells):
    F = {y: np.load(WORK / "lean" / f"{y}.npz") for y in YEARS if (WORK / "lean" / f"{y}.npz").exists()}; at = {y: dict(zip(f["id"], f["fit"])) for y, f in F.items()}; B = buildings(cells); t = time.time(); C_ = {}
    for b in B: C_.setdefault(b["cell"], []).append(b)
    with Pool(int(os.environ.get("JOBS", 4))) as p: B = [b for q in p.imap_unordered(plain, C_.values()) for b in q if b["T"]]
    print(len(B), "buildings,", sum("E" in b["T"] for b in B), "of them by their outline", f"{time.time() - t:.0f}s", flush=True)
    # buildings on the same square of the pictures go together
    key = [tuple(((feet(b["poly"].centroid.coords[0]) - O) / S).astype(int)) for b in B]; G = {}
    for b, k in zip(B, key): G.setdefault(k, []).append(b)
    f = WORK / "since.pkl"; new = pickle.load(open(f, "rb")) if f.exists() else {}       # a new building is not in the older pictures
    todo = [(v, [{y: at[y][b["id"]] for y in at if b["id"] in at[y] and y >= new.get(b["id"], "")} for b in v]) for v in G.values()]; out = {}; cell = {b["id"]: b["cell"] for b in B}
    with Pool(int(os.environ.get("JOBS", 4))) as p:
        for n, (r, s) in enumerate(p.imap_unordered(group, todo)):
            if s > 25: print("slow square", len(r), "buildings", f"{s:.0f}s", flush=True)
            for i, q in r:
                if q: out.setdefault(cell[i], {})[i] = q
            if n % 100 == 99: print(n + 1, "of", len(todo), f"{time.time() - t:.0f}s", flush=True)
    (WORK / "walls").mkdir(exist_ok=True)
    for c, d in out.items(): pickle.dump(d, open(WORK / "walls" / f"{c}.pkl", "wb"))
    R = [q for d in out.values() for q in d.values()]; m = np.array([v for q in R for v in q["moved"].values()]); print(len(B), "buildings,", len(R), "in pictures; walls seen for", sum(bool(q["walls"]) for q in R), "; edges moved by", np.percentile(m, [5, 25, 50, 75, 95]).round(2), f"m; {time.time() - t:.0f}s")
BINS = 16; WHITE = .74
def spread(d):
    """Shares of a direction (degrees from north) in the two bins around it."""
    x = d / 360 * BINS; i = np.floor(x).astype(int); return i % BINS, (i + 1) % BINS, x - i
@njit(cache=True)
def suit(K, S, w, cut, out, SHARE, BRIGHT, CAP):
    """For each house the surface that explains most of its walls: every surface seen on it is tried as the wall, and each reading gives the points of its own surface nearest to that in brightness and hue."""
    A = np.zeros((len(cut) - 1, 3))
    for h in range(len(cut) - 1):
        a, b = cut[h], cut[h + 1]; top = -1e18; bi = -1; bj = 0
        for i in range(a, b):
            for j in range(3):
                if S[i, j] <= 0: continue
                t = 0.
                for m in range(a, b):
                    best = -1e18
                    for k in range(3):
                        if S[m, k] <= 0: continue
                        d0, d1, d2 = K[m, k, 0] - K[i, j, 0], K[m, k, 1] - K[i, j, 1], K[m, k, 2] - K[i, j, 2]; l = (d0 + d1 + d2) / 3; c = (d0 - l) ** 2 + (d1 - l) ** 2 + (d2 - l) ** 2
                        best = max(best, SHARE * np.log(S[m, k]) - min(l * l / .1 + c / .02, CAP))
                    t += w[m] * best
                t += w[a:b].sum() * BRIGHT * (K[i, j, 0] + K[i, j, 1] + K[i, j, 2]) / 3
                if t > top: top = t; bi = i; bj = j
        if bi < 0: continue
        for m in range(a, b):
            best = -1e18
            for k in range(3):
                if S[m, k] <= 0: continue
                d0, d1, d2 = K[m, k, 0] - K[bi, bj, 0], K[m, k, 1] - K[bi, bj, 1], K[m, k, 2] - K[bi, bj, 2]; l = (d0 + d1 + d2) / 3; c = (d0 - l) ** 2 + (d1 - l) ** 2 + (d2 - l) ** 2; t = SHARE * np.log(S[m, k]) - min(l * l / .1 + c / .02, CAP)
                if t > best: best = t; out[m] = k
    return A
def light(H, Y, D, K, S, w, houses, n, turns=40):
    """Splits the readings into one colour for each house and the light of each year and direction. K holds the surfaces of each reading (readings, 3, 3) in logarithms and S their shares;
    the surface that suits the house's other readings best is taken for the wall. Shadows and trees only ever darken a wall, so among the readings of a house the brighter ones count for more."""
    G = np.zeros((n, BINS, 3)); i0, i1, f = spread(D); have = np.bincount(H, minlength=houses); lum = K.mean(2); pick_ = np.argmax(np.where(S > 0, SHARE * np.log(np.maximum(S, 1e-3)) + BRIGHT * lum, -99), 1); at = np.arange(len(H)); order = np.argsort(H, kind="stable"); cut = np.searchsorted(H[order], np.arange(houses + 1)); A = np.zeros((houses, 3)); r = w.copy()
    for t in range(turns):
        g = G[Y, i0] * (1 - f)[:, None] + G[Y, i1] * f[:, None]; C = K[at, pick_] - g; sunny = .15 + np.exp(1.5 * (g.mean(1) - G.mean(2).max(1)[Y])); v = r * sunny
        for h in range(houses):
            q = order[cut[h]:cut[h + 1]]
            if len(q): A[h] = upper(C[q], v[q])
        if t % 5 == 0: Kg = (K - g[:, None])[order]; got = np.zeros(len(H), "i8"); suit(Kg, S[order], v[order] + 1e-9, cut, got, SHARE, BRIGHT, CAP); pick_[order] = got; C = K[at, pick_] - g
        for h in range(houses):
            q = order[cut[h]:cut[h + 1]]
            if len(q): A[h] = upper(C[q], v[q])
        C = K[at, pick_]; e = C - A[H]; use = (have[H] > 1) * r; d = np.abs(e - g).mean(1); r = w / (1 + (d / .3) ** 2)
        for k in range(3):
            num = np.zeros((n, BINS)); den = np.zeros((n, BINS)); np.add.at(num, (Y, i0), use * (1 - f) * e[:, k]); np.add.at(num, (Y, i1), use * f * e[:, k]); np.add.at(den, (Y, i0), use * (1 - f)); np.add.at(den, (Y, i1), use * f)
            m = num.sum(1, keepdims=True) / np.maximum(den.sum(1, keepdims=True), 1e-9); near_ = sum(np.roll(num, j, 1) * q for j, q in ((1, .5), (-1, .5), (2, .2), (-2, .2))); nd = sum(np.roll(den, j, 1) * q for j, q in ((1, .5), (-1, .5), (2, .2), (-2, .2)))
            G[..., k] = (num + .1 * near_ + 3 * m) / (den + .1 * nd + 3)
        G -= G.mean((0, 1))
    g = G[Y, i0] * (1 - f)[:, None] + G[Y, i1] * f[:, None]; return A, G, K[at, pick_] - g, r * (.15 + np.exp(1.5 * (g.mean(1) - G.mean(2).max(1)[Y])))
def upper(c, w, a=PART[0], b=PART[1]):
    """Mean colour of the brighter part of the readings, from the share a to the share b of their weight."""
    o = np.argsort(c.mean(1)); z = np.cumsum(w[o]); z /= z[-1]; lo = np.concatenate([[0], z[:-1]]); t = np.clip(np.minimum(z, b) - np.maximum(lo, a), 0, None); return (c[o] * t[:, None]).sum(0) / t.sum()
PLAIN = ("2015Color", "2018Color")        # the two years whose pictures keep the distances between bright surfaces: a white roof is six times as bright as a shingled one
def curves(roofs):
    """The pictures of the other years were made to look good: their bright tones lie close together, and red brick in the sun comes out pink. The roofs that all years show are the same roofs, so their
    brightnesses must be spread alike: a curve for each year and channel brings its roofs to the spread that they have in the plain years. Returns the function (year, logarithms) -> logarithms."""
    R = {}
    for h, y, r, g, b, n, k in roofs: R.setdefault((h, k), {})[y] = (r, g, b)
    n = len(YEARS); to = {}; have = [y for y in range(n) if sum(y in d for d in R.values()) > 200]; A = np.array([[d[y] for y in have] for d in R.values() if all(y in d for y in have)]); q = np.concatenate([[1, 3], np.arange(6, 95, 4), [96, 98, 99.3]]); T = {y: np.percentile(A[:, k], q, axis=0) for k, y in enumerate(have)}; base = [YEARS.index(y) for y in PLAIN if YEARS.index(y) in have]
    mid = lambda t: t[len(q) // 2]; ref = np.mean([T[y] - mid(T[y]).mean() for y in base], 0) + np.mean([mid(T[y]).mean() for y in base]); print(len(A), "roofs in all years; spread of their brightness", {YEARS[y][:4]: round(float(np.ptp(T[y][[2, -3]].mean(1))), 2) for y in have}, "->", round(float(np.ptp(ref[[2, -3]].mean(1))), 2))
    def even(y, v):
        v = np.asarray(v, float)
        if y not in T: return v
        out = np.empty_like(v)
        for c in range(3): x, z = np.maximum.accumulate(T[y][:, c] + np.arange(len(T[y])) * 1e-6), (ref if y < n else to[y])[:, c]; a = (z[-1] - z[-4]) / (x[-1] - x[-4]); lo = (z[4] - z[0]) / (x[4] - x[0]); u = v[..., c]; out[..., c] = np.where(u > x[-1], z[-1] + np.clip(a, .5, 2) * (u - x[-1]), np.where(u < x[0], z[0] + np.clip(lo, .5, 2) * (u - x[0]), np.interp(u, x, z)))
        return out
    # the pictures taken at an angle do not show every roof: each is brought to the evened plain years on the roofs it shares with them
    even_ = {h: np.mean([even(y, d[y]) for y in base if y in d], 0) for h, d in R.items() if any(y in d for y in base)}
    for y in sorted({y for d in R.values() for y in d if y >= n}):
        P = np.array([(d[y], even_[h]) for h, d in R.items() if y in d and h in even_]); g = np.linspace(4, 96, int(np.clip(len(P) // 12, 4, 20))); T[y], to[y] = np.percentile(P[:, 0], g, axis=0), np.percentile(P[:, 1], g, axis=0); print("angled picture", y - n, len(P), "roofs, their brightness spread", round(float(np.ptp(T[y].mean(1))), 2), "->", round(float(np.ptp(to[y].mean(1))), 2))
    return even
def angled():
    """What oblique.py read: (name, {piece: its walls and roof})."""
    return [pickle.load(open(p, "rb")) for p in sorted((WORK / "walls_oblique").glob("*.pkl"))]
ANGLED = 2.5        # a reading from a picture taken at an angle counts for this many from above: it shows the whole wall
def solve():
    H, Y, D, K, S, w, ids, roofs, tops = [], [], [], [], [], [], [], [], []
    for p in sorted((WORK / "walls").glob("*.pkl")):
        for i, r in pickle.load(open(p, "rb")).items():
            h = len(ids); ids.append(i)
            for y, k, s, n, lean, high, v, up, low, ground, roof in r["walls"]:
                if v is None or v[1] < 40: continue
                u = [q for q in v[0] if not q[4]]
                if not u: continue
                a = np.zeros((3, 3)); b = np.zeros(3)
                for j, q in enumerate(u): a[j], b[j] = q[:3], q[3]
                # a strip that looks like the roof above it or the ground below is less likely to show the wall
                apart = max(min(np.abs(q[:3] - ground).mean(), np.abs(q[:3] - roof).mean()) * (q[3] > .2) for q in map(np.array, u)); H.append(h); Y.append(YEARS.index(y)); D.append(np.degrees(np.arctan2(n[0], n[1])) % 360); K.append(a); S.append(b); w.append(np.sqrt(min(v[1], 900)) * b.sum() * (1 if k == 0 else .5) * np.clip(apart / .25, .12, 1)); tops.append((up, low))
            for y, k, v in r["roofs"]:
                if v is not None and (k == 0 or r["T"] is None): roofs.append((h, YEARS.index(y), *np.log(np.maximum(v[:3], .004)), v[4], k))
    at = {i: h for h, i in enumerate(ids)}; YS = list(YEARS); piece = [None] * len(H); above = len(H); low_ = np.full(3, -9.)
    for name, R in angled():
        YS.append(name); y_ = len(YS) - 1
        for i, r in R.items():
            if r["of"] not in at: at[r["of"]] = len(ids); ids.append(r["of"])
            h = at[r["of"]]
            for y, k, s, n, lean, high, v, up, low, ground, roof in r["walls"]:
                u = [q for q in v[0] if not q[4]] if v is not None and v[1] >= 25 else []
                if not u: continue
                a = np.zeros((3, 3)); b = np.zeros(3)
                for j, q in enumerate(u): a[j], b[j] = q[:3], q[3]
                H.append(h); Y.append(y_); D.append(np.degrees(np.arctan2(n[0], n[1])) % 360); K.append(a); S.append(b); w.append(ANGLED * np.sqrt(min(v[1], 900)) * b.sum()); tops.append((up, low)); piece.append(i)
            for y, k, v in r["roofs"]: roofs.append((h, y_, *np.log(np.maximum(v[:3], .004)), v[4], int(i.split("#")[1]) if "#" in i else 0))
    H, Y, D, K, S, w = map(np.array, (H, Y, D, K, S, w)); N = len(ids); even = curves(roofs)
    for y in range(len(YS)): K[Y == y] = even(y, K[Y == y])
    tops = [tuple(([(*even(y, np.array(z[:3])), *z[3:]) for z in q[0]], q[1]) if q else q for q in t) for t, y in zip(tops, Y)]; roofs = [(h, y, *even(y, np.array(v)), n_, k) for h, y, *v, n_, k in roofs]
    A, G, own, v = light(H, Y, D, K, S, w, N, len(YS))
    # the scale: the brightest tenth of the houses is white paint
    L = A @ np.array([.3, .5, .2]); seen = np.bincount(H, minlength=N) > 0; top = np.percentile(L[seen], 92); m = seen & (np.abs(L - top) < .12); shift = np.log(WHITE * np.array([1.01, 1., .975])) - np.median(A[m], 0); G -= shift; own = own + shift
    # the upper and the lower half of the walls on their own, to find brick below and boards above
    i0, i1, f = spread(D); g = G[Y, i0] * (1 - f)[:, None] + G[Y, i1] * f[:, None]; half = np.full((len(H), 2, 3), np.nan)
    for n, t in enumerate(tops):
        for m, q in enumerate(t):
            u = [z for z in (q[0] if q else []) if not z[4] and z[3] > .2]
            if u and q[1] > 40: half[n, m] = min(u, key=lambda z: np.abs(np.array(z[:3]) - own[n] - g[n]).mean() - .3 * z[3])[:3] - g[n]
    sunny = .15 + np.exp(1.5 * (g.mean(1) - G.mean(2).max(1)[Y])); age = np.array([2026 - int(y[:4]) for y in YS]); u = v * np.exp(-age[Y] / 9); order = np.argsort(H, kind="stable"); cut = np.searchsorted(H[order], np.arange(N + 1)); out = {}      # newer pictures count for more: houses are painted again
    Q = np.array(roofs); RH, RY = Q[:, 0].astype(int), Q[:, 1].astype(int); tone = Q[:, 2:5] - np.array([np.median(Q[RY == y, 2:5], 0) if (RY == y).any() else np.zeros(3) for y in range(len(YS))])[RY] + np.log(np.array([.150, .143, .140])); ro = np.argsort(RH, kind="stable"); rc = np.searchsorted(RH[ro], np.arange(N + 1))
    for h, i in enumerate(ids):
        q = order[cut[h]:cut[h + 1]]; c = None
        if len(q):
            m = upper(own[q], u[q]); a = own[q] - own[q].mean(1, keepdims=True); t = u[q] * sunny[q] ** 2; m = m.mean() + np.array([wmedian(a[:, k], t) for k in range(3)])       # the hue from walls in the sun: shade is blue
            leaf = m[1] - m[0] > .06 and m[1] - m[2] > .14 and m.mean() < -1.3; c = (tuple(np.minimum(np.exp(m), .82)), len(q), len(set(Y[q])), float(u[q].sum()) * (.2 if leaf else 1), float((np.abs(own[q] - m).mean(1) * u[q]).sum() / u[q].sum()))
        q = ro[rc[h]:rc[h + 1]]; o = None
        paint = lambda q: tuple(np.exp([wmedian(tone[q, k], np.exp(-age[RY[q]] / 3.) * Q[q, 5]) for k in range(3)])); own_ = {int(k): paint(q[Q[q, 6] == k]) for k in np.unique(Q[q, 6])}
        if len(q): o = own_.get(0) or paint(q)
        e = order[cut[h]:cut[h + 1]]; e = e[np.isfinite(half[e]).all((1, 2))]; z = tuple(tuple(np.minimum(np.exp(upper(half[e, m], u[e])), .82)) for m in (0, 1)) + (len(e),) if len(e) > 1 else None
        out[i] = dict(wall=c, roof=o, halves=z, roofs=own_)       # roofs: one for each piece of levels.py
    # a large building is seldom of one colour: each piece that a picture shows at an angle is solved again on its own readings, with those of the whole building as a weak hint
    P = {}
    for n in range(above, len(H)): P.setdefault(piece[n], []).append(n)
    whole = {}
    for n in range(above): whole.setdefault(H[n], []).append(n)
    P = {i: q for i, q in P.items() if v[q].sum() > 12}; idx = [np.array(q + whole.get(H[q[0]], [])) for q in P.values()]; q = np.concatenate(idx); cut = np.concatenate([[0], np.cumsum([len(k) for k in idx])]); ww = u[q] * np.where(q < above, .2 / ANGLED, 1.); Kg = K[q] - g[q][:, None] + 0; got = np.zeros(len(q), "i8"); suit(Kg, S[q], ww + 1e-9, cut, got, SHARE, BRIGHT, CAP); C_ = Kg[np.arange(len(q)), got]
    for n, i in enumerate(P):
        k = slice(cut[n], cut[n + 1]); c, t = C_[k], ww[k] * sunny[q[k]] ** 2; m = upper(c, ww[k]); a = c - c.mean(1, keepdims=True); m = m.mean() + np.array([wmedian(a[:, j], t) for j in range(3)]); mine = q[k] >= above
        if i in out and "#" not in i: continue
        out[i] = dict(wall=(tuple(np.minimum(np.exp(m), .82)), int(mine.sum()), len(set(Y[q[k]])), float(ww[k][mine].sum()), float((np.abs(c - m).mean(1) * ww[k]).sum() / ww[k].sum())), roof=None, halves=None, roofs={}, piece=True)
    pickle.dump(out, open(WORK / "colours.pkl", "wb")); np.savez(WORK / "light.npz", G=G, H=H, Y=Y, D=D, own=own, v=v, years=np.array(YS), ids=np.array(ids), piece=np.array([p or "" for p in piece]))
    print(N, "buildings,", seen.sum(), "with a wall in a picture,", sum(o["wall"] is not None and o["wall"][2] > 1 for o in out.values()), "in two years or more"); agree(H, Y, own, v)
def wmedian(x, w): o = np.argsort(x); c = np.cumsum(w[o]); return x[o][np.searchsorted(c, c[-1] / 2)]
def lab(c):
    c = np.asarray(c, float); M = np.array([[.4124, .3576, .1805], [.2126, .7152, .0722], [.0193, .1192, .9505]]); x = np.clip(c, 0, 1) @ M.T / np.array([.9505, 1, 1.089]); f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116); return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)
def agree(H, Y, own, v):
    """How far apart the colours are that two years give for the same house, against two years of two different houses."""
    P = {}
    for h, y, c, w in zip(H, Y, own, v): P.setdefault((h, y), []).append((w, c))
    K = {}
    for (h, y), q in P.items(): w = np.array([a for a, _ in q]); K.setdefault(h, []).append((w.sum(), upper(np.array([c for _, c in q]), w)))
    a, b = [], []
    for q in K.values():
        q = sorted(q, key=lambda t: -t[0])[:2]
        if len(q) == 2 and q[1][0] > np.median(v): a.append(q[0][1]); b.append(q[1][1])
    a, b = lab(np.exp(a)), lab(np.exp(b)); e = np.sqrt(((a - b) ** 2).sum(1)); o = np.sqrt(((a - np.roll(b, 7, 0)) ** 2).sum(1)); print(f"two years on the same house: dE {np.percentile(e, [25, 50, 75]).round(1)} over {len(e)} houses; on two different houses: {np.percentile(o, [25, 50, 75]).round(1)}")
if __name__ == "__main__":
    cmd, *a = sys.argv[1:]; cells = {tuple(map(int, q.split(","))) for q in a}
    if cmd == "read": read(cells)
    else: solve()
