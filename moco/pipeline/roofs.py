"""Real roof shapes: split the surface model inside a footprint into planes, then mesh the roof and list the walls. Used by cells.py.

build((id, tags, polygon, err)) gives a dict with the base height, the roof mesh (v, f) and the walls (x0, y0, x1, y1, ztop0, ztop1, u0, W). `err` is the
largest height error of the roof mesh in metres. G["dom"] is the surface in metres every half metre and G["dtm"] the ground, both as grid.Grid."""
import area, numpy as np, shapely, triangle
from numba import njit
from pydelatin import Delatin
from rasterio import features
from rasterio.transform import from_origin
from scipy import ndimage as ni
from shapely.geometry import Polygon

@njit(cache=True)
def local_planes(z, m, R):
    """Least-squares plane in a (2R+1)^2 window, ignoring pixels more than 0.7 m from the centre."""
    H, W = z.shape
    P = np.zeros((H, W, 3)); E = np.full((H, W), 9.0)
    for r in range(H):
        for c in range(W):
            if not m[r, c]: continue
            n = sx = sy = sz = sxx = syy = sxy = sxz = syz = szz = 0.0
            for i in range(max(0, r - R), min(H, r + R + 1)):
                for j in range(max(0, c - R), min(W, c + R + 1)):
                    if m[i, j]:
                        d = z[i, j] - z[r, c]
                        if abs(d) < 0.7:
                            x = j - c; y = i - r
                            n += 1; sx += x; sy += y; sz += d; sxx += x*x; syy += y*y; sxy += x*y; sxz += x*d; syz += y*d; szz += d*d
            if n < 8: continue
            A = np.array([[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n + 1e-6]]) + np.eye(3) * 1e-6
            p = np.linalg.solve(A, np.array([sxz, syz, sz]))
            P[r, c] = p
            e = szz - p[0]*sxz - p[1]*syz - p[2]*sz
            E[r, c] = np.sqrt(max(e, 0) / n)
    return P, E

@njit(cache=True)
def grow(z, m, P, E, tol, slope_tol, minpx):
    H, W = z.shape
    lab = np.full((H, W), -1, np.int32)
    order = np.argsort(E.ravel())
    planes = []
    stack = np.empty((H * W, 2), np.int32)
    seen = np.full((H, W), -1, np.int32)
    k = 0
    for o in order:
        r0 = o // W; c0 = o % W
        if not m[r0, c0] or lab[r0, c0] >= 0: continue
        if E[r0, c0] > 0.12: break
        a = P[r0, c0, 0]; b = P[r0, c0, 1]; d = z[r0, c0] + P[r0, c0, 2] - a*c0 - b*r0
        S = np.zeros((3, 3)); T = np.zeros(3); n = 0; nxt = 24
        top = 1; stack[0, 0] = r0; stack[0, 1] = c0; seen[r0, c0] = k; head = 0
        while head < top:
            r = stack[head, 0]; c = stack[head, 1]; head += 1
            if abs(z[r, c] - (a*c + b*r + d)) > tol: continue
            if n > 12 and E[r, c] < 0.12 and np.hypot(P[r, c, 0] - a, P[r, c, 1] - b) > slope_tol: continue
            lab[r, c] = k; n += 1
            v = np.array([float(c), float(r), 1.0])
            for i in range(3):
                T[i] += v[i] * z[r, c]
                for j in range(3): S[i, j] += v[i] * v[j]
            if n == nxt:
                q = np.linalg.solve(S + np.eye(3) * 1e-6, T); a, b, d = q[0], q[1], q[2]; nxt = int(nxt * 1.6)
            for w in range(4):
                i = r + (w == 0) - (w == 1); j = c + (w == 2) - (w == 3)
                if 0 <= i < H and 0 <= j < W and m[i, j] and lab[i, j] < 0 and seen[i, j] != k:
                    seen[i, j] = k; stack[top, 0] = i; stack[top, 1] = j; top += 1
        if n < minpx:
            for i in range(top):
                if lab[stack[i, 0], stack[i, 1]] == k: lab[stack[i, 0], stack[i, 1]] = -2
            continue
        q = np.linalg.solve(S + np.eye(3) * 1e-6, T)
        planes.append((q[0], q[1], q[2])); k += 1
    return lab, planes

@njit(cache=True)
def relax(z, m, lab, pl, iters, lam):
    """Fill gaps and straighten boundaries: each pixel takes the neighbouring plane with the lowest cost."""
    H, W = z.shape
    for it in range(iters):
        ch = 0
        for r in range(H):
            for c in range(W):
                if not m[r, c]: continue
                best = 1e9; bl = lab[r, c]
                for i in range(-1, 2):
                    for j in range(-1, 2):
                        rr = r + i; cc = c + j
                        if rr < 0 or cc < 0 or rr >= H or cc >= W or lab[rr, cc] < 0: continue
                        l = lab[rr, cc]; same = 0; tot = 0
                        for ii in range(-1, 2):
                            for jj in range(-1, 2):
                                q = r + ii; s = c + jj
                                if (ii or jj) and 0 <= q < H and 0 <= s < W and lab[q, s] >= 0:
                                    tot += 1; same += lab[q, s] == l
                        cost = min(abs(z[r, c] - (pl[l, 0]*c + pl[l, 1]*r + pl[l, 2])), 1.5) + lam * (tot - same)
                        if cost < best: best = cost; bl = l
                if bl != lab[r, c]: ch += 1; lab[r, c] = bl
        if ch == 0: break
    return lab

def rdp1(s, z, tol):
    """Indices of a 1D polyline simplified to tol."""
    keep = {0, len(s) - 1}; st = [(0, len(s) - 1)]
    while st:
        a, b = st.pop()
        if b - a < 2: continue
        d = np.abs(z[a+1:b] - np.interp(s[a+1:b], [s[a], s[b]], [z[a], z[b]]))
        i = int(d.argmax())
        if d[i] > tol: i += a + 1; keep.add(i); st += [(a, i), (i, b)]
    return sorted(keep)

def turn(poly):
    """Direction of the outline: the angle, up to quarter turns, that most of its length follows."""
    q = np.array(poly.exterior.coords); e = np.diff(q, axis=0); return float(np.angle((np.hypot(*e.T) * np.exp(4j * np.arctan2(e[:, 1], e[:, 0]))).sum()) / 4)

def planes_of(I, z, good, col, row, res, old, fresh, own):
    """A plane for each part of a roof, from its own cells: level, unless a tilt fits them much better. `old` and `fresh` spare the parts that did not change since the last time."""
    P = np.zeros((len(own), 3)); order = np.argsort(I, axis=None, kind="stable"); cut = np.r_[0, np.cumsum(np.bincount(I.ravel(), minlength=len(own)))]; Z, X, Y, K = z.ravel()[order], col.ravel()[order], row.ravel()[order], good.ravel()[order]
    for k in range(len(own)):
        if old is not None and own[k] not in fresh: P[k] = old[own[k]]; continue
        s = slice(cut[k], cut[k + 1]); t = K[s] & np.isfinite(Z[s]); t = t if t.sum() > 3 else np.isfinite(Z[s]); q, x, y = Z[s][t], X[s][t].astype(float), Y[s][t].astype(float); h = np.median(q); P[k, 2] = h; e0 = np.abs(q - h).mean()
        if len(q) < 40 or e0 < .12: continue
        A = np.column_stack([x - x.mean(), y - y.mean(), np.ones(len(x))]); w = np.ones(len(x))
        for _ in range(6): p = np.linalg.solve((A * w[:, None]).T @ A + np.eye(3) * 1e-6, (A * w[:, None]).T @ q); d = np.abs(A @ p - q); w = 1 / np.maximum(d, .05)
        if .05 < np.hypot(p[0], p[1]) / res < 1.6 and np.abs(A @ p - q).mean() < .55 * e0: P[k] = p[0], p[1], p[2] - p[0] * x.mean() - p[1] * y.mean()
    return P

def regions(poly, lab, pl, z, m, b, res):
    """The parts of a roof, each with its plane: [(polygon, (a, b, c))] with height = a x + b y + c, x and y counted from the corner b[0], b[3] of the raster. They fill the outline without gaps.
    The labels of the planes are looked at along the direction of the building, where a straight step makes a straight line of cells; small parts go to the neighbour that is nearest in height."""
    H, W = z.shape; th = turn(poly); R = np.array([[np.cos(th), np.sin(th)], [-np.sin(th), np.cos(th)]]); o = np.array(poly.centroid.coords[0]); q = (np.vstack([np.array(r.coords) for r in (poly.exterior, *poly.interiors)]) - o) @ R.T; lo = q.min(0) - 1; n = np.ceil((q.max(0) + 1 - lo) / res).astype(int)
    X, Y = np.meshgrid(lo[0] + (np.arange(n[0]) + .5) * res, lo[1] + (np.arange(n[1]) + .5) * res); p = np.column_stack([X.ravel(), Y.ravel()]) @ R + o; c = np.clip(((p[:, 0] - b[0]) / res).astype(int), 0, W - 1); r = np.clip(((b[3] - p[:, 1]) / res).astype(int), 0, H - 1); L = lab[r, c].reshape(n[1], n[0])
    L = np.unique(L, return_inverse=True)[1].reshape(L.shape); zz = z[r, c].reshape(L.shape); good = m[r, c].reshape(L.shape); col, row = c.reshape(L.shape), r.reshape(L.shape)
    def share(L):      # each cell takes the label that most of its neighbours have
        best, out = np.zeros(L.shape), L.copy()
        for k in np.unique(L): w = ni.uniform_filter((L == k).astype("f4"), 5, mode="nearest"); t = w > best + 1e-4; out[t] = k; best[t] = w[t]
        return out
    if L.max() < 120: L = share(L)
    at = lambda k, y, x: P[k, 0] * x + P[k, 1] * y + P[k, 2]; inside = features.rasterize([shapely.transform(poly, lambda v: ((v - o) @ R.T - lo) / res)], L.shape).astype(bool)
    def piecesof(L):      # connected parts
        I, at0 = np.zeros(L.shape, int), 0; own = []
        for k in np.unique(L): a, n_ = ni.label(L == k); I[a > 0] = a[a > 0] + at0; at0 += n_; own += [k] * n_
        return I - 1, np.array(own)
    least = max(10., min(.012 * poly.area, 40.)) / res ** 2
    for turn_ in range(400):
        I, own = piecesof(L); L = I; P = planes_of(I, zz, good, col, row, res, P if turn_ else None, fresh if turn_ else None, own); own = np.arange(len(own)); fresh = set(); size = np.bincount(I[inside], minlength=len(own)); order = np.argsort(size); D = {}
        for a, b_, y, x in ((I[:, :-1], I[:, 1:], row[:, 1:], col[:, 1:]), (I[:-1], I[1:], row[1:], col[1:])):
            t = a != b_; u, v = np.minimum(a[t], b_[t]), np.maximum(a[t], b_[t]); d = np.abs(at(own[u], y[t], x[t]) - at(own[v], y[t], x[t])); key = u * len(own) + v
            for g in np.unique(key): w = key == g; e = D.setdefault((int(g) // len(own), int(g) % len(own)), [0, 0., 0.]); e[0] += w.sum(); e[1] += d[w].sum(); e[2] = max(e[2], d[w].max())
        if not D: break
        near = {}
        for (u, v), e in D.items(): near.setdefault(u, []).append((e[1] / e[0], v)); near.setdefault(v, []).append((e[1] / e[0], u))
        done = set(); any_ = False
        for k in order:       # several at once, as long as they do not touch each other
            if size[k] >= least or k not in near or k in done: continue
            v = min(near[k])[1]
            if v in done: continue
            L = np.where(I == k, v, L); done |= {k, v}; fresh |= {k, v}; any_ = True
        for (u, v), e in D.items():      # two parts at the same height are one
            if u in done or v in done or e[1] / e[0] > .3 or np.hypot(*(P[own[u], :2] - P[own[v], :2])) / res > .05: continue
            a, k = (u, v) if size[u] >= size[v] else (v, u); L = np.where(I == k, a, L); done |= {u, v}; fresh |= {u, v}; any_ = True
        if not any_: break
    S = [(shapely.geometry.shape(g), int(k)) for g, k in features.shapes(I.astype("i4"), connectivity=4)]; G_ = shapely.coverage_simplify(np.array([g for g, _ in S]), 4.5, simplify_boundary=False) if len(S) > 1 else [S[0][0]]; out = []
    for g, (_, k) in zip(G_, S):
        g = shapely.transform(g, lambda v: (v * res + lo) @ R + o); g = shapely.intersection(poly, g) if len(S) > 1 else poly
        for h in getattr(g, "geoms", [g]):
            if h.geom_type == "Polygon" and h.area > .5: out.append((shapely.geometry.polygon.orient(h.simplify(.02)), P[k]))
    return out

def stand(parts, b, res, lo, hi):
    """Roof and walls out of such parts. Every part stands on its own walls down to the ground; between parts of the same height nobody sees them, and at a step they are the wall above the lower roof."""
    at = lambda q, p: np.clip(p[0] * ((q[:, 0] - b[0]) / res - .5) + p[1] * ((b[3] - q[:, 1]) / res - .5) + p[2], lo, hi); rings = []; same = {}
    for k, (g, p) in enumerate(parts):
        for r in (g.exterior, *g.interiors):
            q = np.array(r.coords)[:-1]
            if len(q) < 3: continue
            # cells.houses tells rings apart by the jump between them: none may begin where the last one did
            if rings and np.hypot(*(q[0] - rings[-1][1][0])) < .1: q = np.roll(q, -1, 0)
            z = at(q, p); rings.append((k, q, z))
            for i, c in enumerate(np.round(q * 10).astype(int)): same.setdefault(tuple(c), []).append((len(rings) - 1, i, z[i]))
    for v in same.values():       # corners that lie nearly at one height meet there
        v.sort(key=lambda t: t[2]); a = 0
        for i in range(1, len(v) + 1):
            if i == len(v) or v[i][2] - v[i - 1][2] > .35:
                if i - a > 1:
                    mean = np.mean([t[2] for t in v[a:i]])
                    for r, j, _ in v[a:i]: rings[r][2][j] = mean
                a = i
    V, Z, walls, F, start = [], [], [], [], 0
    for k in range(len(parts)):
        mine = [r for r in rings if r[0] == k]; n = 0
        for _, q, z in mine:
            e = np.roll(q, -1, 0); L = np.hypot(*(e - q).T); ez = np.roll(z, -1); walls += [(*q[i], *e[i], z[i], ez[i], 0., L[i]) for i in range(len(q))]; V.append(q); Z.append(z); n += len(q)
        if not mine: continue
        # GEOS and not triangle, which crashes where a hole touches the outline in one point
        q = np.vstack([q for _, q, _ in mine]); where = {tuple(c): i for i, c in enumerate(q.tolist())}; t = shapely.get_parts(shapely.constrained_delaunay_triangles(Polygon(mine[0][1], [r[1] for r in mine[1:]])))
        F.append(np.array([[where[tuple(c)] for c in p[:3]] for p in shapely.get_coordinates(t).reshape(-1, 4, 2).tolist()], int).reshape(-1, 3) + start); start += n
    return np.column_stack([np.vstack(V), np.concatenate(Z)]).astype("f4"), np.vstack(F).astype("i4"), np.array(walls, "f4")

G = {}
def ground(xy):
    z = G["dtm"].at(xy[:, 0], xy[:, 1])
    return np.nan_to_num(z, nan=0.)

STEPS = lambda poly, med: getattr(area, "STEPS", False) and (poly.area > 400 or med > 11)       # which buildings are drawn as flat and tilted parts with walls between; small houses get one surface
def build(job):
    try: return _build(*job)
    except Exception as e: return dict(id=job[0], err=repr(e)[:200])

def _build(oid, tags, poly, err):
    poly = shapely.geometry.polygon.orient(poly.simplify(.2))
    if poly.geom_type != "Polygon" or poly.area < 6: return None
    rings = [np.array(poly.exterior.coords)[:-1]] + [np.array(i.coords)[:-1] for i in poly.interiors if Polygon(i).area > 4]
    if len(rings) > 1:       # a hole that touches the outline or another hole stops the triangulation dead
        edge = shapely.linearrings(rings[0]); keep = [rings[0]]
        for r in rings[1:]:
            h = shapely.linearrings(r)
            if h.distance(edge) > .05: keep.append(r); edge = shapely.union(edge, h)
        rings = keep
    poly = Polygon(rings[0], rings[1:])
    g = ground(np.vstack(rings)); zb = float(np.median(g)); zmin = float(g.min())
    dg = G["dom"]; res = dg.res
    x0, y0, x1, y1 = poly.bounds
    a, b = dg.window(x0 - 1.5, y0 - 1.5, x1 + 1.5, y1 + 1.5)
    a = np.array(a, "f8"); H, W = a.shape
    tr = from_origin(b[0], b[3], res, res)
    inner = poly.buffer(-.55)
    m = features.rasterize([inner], (H, W), transform=tr).astype(bool) if not inner.is_empty else np.zeros((H, W), bool)
    m &= np.isfinite(a)
    med = float(np.median(a[m])) - zb if m.sum() > 8 else 0
    try: lv = float(tags.get("building:levels", 0))
    except ValueError: lv = 0
    told = float(tags.get("height") or 0)
    # Ground inside the outline: the outline lies a little off the survey, or part of the building is newer. The roof next to it is carried on over it.
    low = m & (a < zb + 1.8); gone = low.sum() / max(m.sum(), 1); rest = m & ~ni.binary_dilation(low)
    # Trees over a house: the survey is the highest return, so a crown hides the roof. The roof is the lowest common level among the smooth cells, and cells far
    # above it belong to a tree. A house that is all crown gets the height on the map.
    hid = False
    if poly.area < 600 and rest.sum() >= 8 and "of" not in tags:
        q = rest & (local_planes(np.nan_to_num(a, nan=zb), rest, 1)[1] < .1); hs = a[q if q.sum() >= max(8, .08 * rest.sum()) else rest] - zb; lv0 = float(np.percentile(hs, 35)); known = told if told > 2 else lv * 3.1 + 1 if lv else 0
        hid = lv0 > (known + 6 if known else 15) and q.sum() < .45 * rest.sum(); rest &= a < zb + lv0 + 5
    if m.sum() < 8 or med < 1.8 or gone > .3 and told > 8 or rest.sum() < 8 or hid:
        # not in the survey, or newer than it: a flat block of the mapped height. An outline that was only read off a picture and has nothing standing on it is left out
        if m.sum() >= 8 and med < 1.0 and tags.get("src") != "Open" and not lv: return None
        if told > 30 and not lv and med < 1.8 and poly.area < 600: told *= .3048       # a slender tower that the survey does not see: a height in feet
        h = told + 1.5 * hid if 2 < told < 200 else lv * 3.1 + 1 if lv else 3. if poly.area < 40 else 6.5
        lab = np.zeros((H, W), np.int32); pl = np.array([[0., 0., zb + h]]); src = "map"
    else:
        m = rest; z = ni.median_filter(np.where(m, a, a[tuple(ni.distance_transform_edt(~m, return_distances=False, return_indices=True))]), 3)
        z = np.clip(z, zb + 1.5, None); src = "survey"
        P, E = local_planes(z, m, 2)
        lab, pl = grow(z, m, P, E, .28, .1, max(12, int(.015 * m.sum())))
        if len(pl) == 0:
            lab = np.where(m, 0, -1).astype(np.int32); pl = [(0., 0., float(np.median(z[m])))]
        pl = np.array(pl); lab = lab.astype(np.int32); lab[~m] = -1
        lab = relax(z, m, lab, pl, 40, .05)
        pl[:, :2] = np.clip(pl[:, :2], -4 * res, 4 * res)  # spires can be steep, noise cannot
    # extend labels past the eroded mask to the footprint edge
    idx = ni.distance_transform_edt(lab < 0, return_distances=False, return_indices=True)
    lab = lab[idx[0], idx[1]]
    rr, cc = np.mgrid[0:H, 0:W]
    zz = pl[lab, 0] * cc + pl[lab, 1] * rr + pl[lab, 2]
    lo, hi = (np.percentile(a[m], [0, 100]) if m.any() and src == "survey" else (zz.min(), zz.max()))
    zz = np.clip(zz, max(lo - .6, zb + 1.6), hi + .4)
    if src == "survey" and STEPS(poly, med):
        P_ = regions(poly, lab, pl, z, m, b, res); v, f, w = stand(P_, b, res, max(lo - .6, zb + 1.6), hi + .4)
        if len(v) <= (255 if poly.area < 2500 else 900):
            q = np.concatenate([[p[0] * ((g.representative_point().x - b[0]) / res - .5) + p[1] * ((b[3] - g.representative_point().y) / res - .5) + p[2]] for g, p in P_]); area_ = np.array([g.area for g, _ in P_]); top = np.sort(q)[::-1][np.searchsorted(np.cumsum(area_[np.argsort(-q)]), .05 * area_.sum())]
            return dict(id=oid, tags=tags, poly=poly, zb=zb, zmin=zmin, zt=float(np.clip(top, zb + 1.6, hi + .4)), eave=float(np.average(np.minimum(w[:, 4], w[:, 5]), weights=w[:, 7])), v=v, f=f, walls=w, src=src, planes=len(P_), slope=float(np.median(np.hypot(pl[lab[m], 0], pl[lab[m], 1]) / res)))
    # A plane also fills the gaps around it, and a steep one then runs far past the real roof. There the surveyed surface itself is used.
    # Survey above the plane counts only on large or tall buildings: over a house it is mostly a tree.
    off = np.zeros((H, W), bool)
    if src == "survey":
        big = poly.area > 900 or med > 25; d = np.where(m, zz - z, 0); off = (d > 1) | big & (d < -1); off = ni.binary_opening(off, np.ones((2, 2))); off = ni.binary_dilation(off) & m & (np.abs(d) > .4)
        near = ni.median_filter(z, 3)[idx[0], idx[1]]; off = off[idx[0], idx[1]]; zz = np.where(off, np.clip(near, max(lo - .6, zb + 1.6), hi + .4), zz)
    def zat(p):
        c = np.clip(((p[:, 0] - b[0]) / res - .5), 0, W - 1.001); r = np.clip(((b[3] - p[:, 1]) / res - .5), 0, H - 1.001)
        l = lab[np.round(r).astype(int), np.round(c).astype(int)]
        r_, c_ = np.round(r).astype(int), np.round(c).astype(int); return np.where(off[r_, c_], zz[r_, c_], np.clip(pl[l, 0] * c + pl[l, 1] * r + pl[l, 2], max(lo - .6, zb + 1.6), hi + .4))
    # boundary vertices with heights, and wall segments
    V, Z, S, walls = [], [], [], []
    step = .5; tol = max(.2, err * .7)
    for ring in rings:
        first = len(V)
        for i in range(len(ring)):
            p, q = ring[i], ring[(i + 1) % len(ring)]; L = np.hypot(*(q - p))
            if L < .02: continue
            n = max(2, int(L / step) + 1); s = np.linspace(0, 1, n)
            nrm = np.array([-(q - p)[1], (q - p)[0]]) / L * .3
            zs = zat(p + (q - p) * s[:, None] + nrm)
            k = rdp1(s * L, zs, tol)
            for j in k[:-1]: V.append(p + (q - p) * s[j]); Z.append(zs[j])
            for u, v in zip(k[:-1], k[1:]):
                walls.append((*(p + (q - p) * s[u]), *(p + (q - p) * s[v]), zs[u], zs[v], s[u] * L, L))
        nn = len(V) - first
        S += [(first + i, first + (i + 1) % nn) for i in range(nn)]
    V = np.array(V); Z = np.array(Z)
    if off.any() or len(np.unique(lab[m])) > 1 or np.abs(pl[:, :2]).max() > .02:
        t = Delatin(np.ascontiguousarray(zz.astype("f4")), max_error=err, max_points=900)
        tv = np.array(t.vertices).reshape(-1, 3)
        # Delatin puts row 0 at y = H-1
        px = b[0] + (tv[:, 0] + .5) * res; py = b[3] - ((H - 1 - tv[:, 1]) + .5) * res
        r = np.round((b[3] - py) / res - .5).astype(int); c = np.round((px - b[0]) / res - .5).astype(int)
        pt = shapely.points(px, py); ok = shapely.contains(poly, pt) & (shapely.distance(poly.boundary, pt) > .5)
        V = np.vstack([V, np.column_stack([px, py])[ok]]); Z = np.concatenate([Z, zz[r, c][ok]])
    d = dict(vertices=V, segments=np.array(S))
    if len(rings) > 1:
        d["holes"] = np.array([Polygon(r).representative_point().coords[0] for r in rings[1:]])
    T = triangle.triangulate(d, "p")
    tv = T["vertices"]
    if len(tv) > len(V): Z = np.concatenate([Z, zat(tv[len(V):])])
    return dict(id=oid, tags=tags, poly=poly, zb=zb, zmin=zmin, zt=float(np.percentile(Z, 95)), eave=float(np.median([w[4] for w in walls])),
                v=np.column_stack([tv, Z]).astype("f4"), f=T["triangles"].astype("i4"), walls=np.array(walls, "f4"), src=src,
                planes=len(pl), slope=float(np.median(np.hypot(pl[lab[m], 0], pl[lab[m], 1]) / res)) if m.any() else 0)

