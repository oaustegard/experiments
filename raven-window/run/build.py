"""Cuts the window: every memory gets the same area of glass.   python3 run/build.py COUNTS.json web/window.json [PREVIEW.png]

COUNTS.json comes from gather.py and holds numbers only. The raven's panes are the living memories, the clear glass around it the
replaced ones, the border the private ones. Regions and panes are weighted Voronoi cells on a grid of one unit, in a metric
stretched along the feathers; their weights are adjusted until each has the area its memories call for. The borders between
cells are then traced, smoothed and cut into polygons and lead."""
import base64, json, sys
import numpy as np, mapbox_earcut as earcut
from scipy import ndimage as nd
from scipy.optimize import linear_sum_assignment
from scipy.spatial.distance import cdist
from shapely import contains_xy
from shapely.affinity import scale
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import polygonize, unary_union
import bird as B

H = 1660; PAD = 4; rng = np.random.default_rng(7)

def cells(px, py, S, target, ang, stretch, turns=60, move=True, grow=.6):
    """Weighted Voronoi cells of the pixels px, py around the sites S with the areas target. Returns labels and sites."""
    S = S.astype(float).copy(); n = len(S); w = np.zeros(n); tgt = target / target.sum() * len(px); lab = None; P = np.c_[px, py].astype(np.float32); c, s = np.cos(ang).astype(np.float32), np.sin(ang).astype(np.float32); k = np.sqrt(stretch).astype(np.float32)
    # the metric belongs to the pixel, so cells follow the feathers under them
    for it in range(turns):
        best = np.full(len(px), np.inf, np.float32); lab = np.zeros(len(px), np.int32)
        for i in range(n):
            dx, dy = P[:, 0] - S[i, 0], P[:, 1] - S[i, 1]; d = ((dx * c + dy * s) / k) ** 2 + ((-dx * s + dy * c) * k) ** 2 - w[i]; m = d < best; best[m] = d[m]; lab[m] = i
        a = np.bincount(lab, minlength=n); 
        if move and it < turns * .75:
            S[a > 0, 0] = (np.bincount(lab, P[:, 0], n) / np.maximum(a, 1))[a > 0]; S[a > 0, 1] = (np.bincount(lab, P[:, 1], n) / np.maximum(a, 1))[a > 0]
        for i in np.nonzero(a == 0)[0]: q = rng.integers(len(px)); S[i] = P[q]; w[i] = w.mean()
        w += grow * (tgt - a) / np.pi * 1.2; w -= w.mean()
    return lab, S, np.bincount(lab, minlength=n) / tgt

def whole(L, mask, ids):
    """Each label keeps its largest piece; the crumbs go to whichever label they touch."""
    out = L.copy(); out[~mask] = -1
    for i in ids:
        q, n = nd.label(out == i)
        if n > 1: z = np.bincount(q.ravel()); z[0] = 0; out[(q > 0) & (q != z.argmax())] = -2
    while (out == -2).any():
        idx = nd.distance_transform_edt((out < 0), return_distances=False, return_indices=True); hole = out == -2; near = np.zeros_like(hole); ok = out >= 0
        near = hole & (nd.binary_dilation(ok, iterations=2)); 
        if not near.any(): out[hole] = out[idx[0], idx[1]][hole]; break
        out[near] = out[idx[0], idx[1]][near]
    return out

def seeds(px, py, n):
    pts = np.c_[px, py]; S = pts[rng.choice(len(pts), n, replace=False)].astype(float); sub = pts[rng.choice(len(pts), min(len(pts), 6000), replace=False)]
    for _ in range(25): l = cdist(sub, S).argmin(1); a = np.bincount(l, minlength=n); ok = a > 0; S[ok, 0] = (np.bincount(l, sub[:, 0], n) / np.maximum(a, 1))[ok]; S[ok, 1] = (np.bincount(l, sub[:, 1], n) / np.maximum(a, 1))[ok]
    return S

def trace(L):
    """The lines between labels as chains of points between junctions: (left label, right label, points)."""
    h, w = L.shape; nb = {}
    ys, xs = np.nonzero(L[:, 1:] != L[:, :-1]);                                              # upright unit edges
    for y, x in zip(ys.tolist(), xs.tolist()): a, b = (y, x + 1), (y + 1, x + 1); nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
    ys, xs = np.nonzero(L[1:] != L[:-1])
    for y, x in zip(ys.tolist(), xs.tolist()): a, b = (y + 1, x), (y + 1, x + 1); nb.setdefault(a, []).append(b); nb.setdefault(b, []).append(a)
    used = set(); out = []; sides = lambda a, b: (int(L[min(a[0], b[0]), a[1] - 1]), int(L[min(a[0], b[0]), a[1]])) if a[1] == b[1] else (int(L[a[0] - 1, min(a[1], b[1])]), int(L[a[0], min(a[1], b[1])]))
    def walk(a, b):
        P = [a, b]; used.add((a, b)); used.add((b, a))
        while len(nb[b]) == 2 and b != P[0]: c = nb[b][0] if nb[b][0] != a else nb[b][1]; a, b = b, c; P.append(b); used.add((a, b)); used.add((b, a))
        out.append((*sorted(sides(P[0], P[1])), np.array(P, float)[:, ::-1]))
    for a in [k for k, v in nb.items() if len(v) != 2]:
        for b in nb[a]:
            if (a, b) not in used: walk(a, b)
    for a in nb:
        for b in nb[a]:
            if (a, b) not in used: walk(a, b)
    return out

def smooth(P, s):
    if len(P) < 4: return P
    n = int(4 * s) + 2; ring = np.allclose(P[0], P[-1])
    if ring: Q = np.vstack([P[:-1]] * 3); G = nd.gaussian_filter1d(Q, s, axis=0)[len(P) - 1:2 * len(P) - 1]; return G
    k = min(n, len(P) - 1); Q = np.vstack([2 * P[0] - P[k:0:-1], P, 2 * P[-1] - P[-2:-k - 2:-1]]); G = nd.gaussian_filter1d(Q, s, axis=0)[k:k + len(P)]; G[0], G[-1] = P[0], P[-1]; return G

def main(src, out, preview=None):
    D = json.load(open(src)); names = D["topics"]; panes = D["panes"]; T = np.array([p["t"] for p in panes]); N = np.array([p["n"] for p in panes]); sim = np.array(D["similar"]); replaced = np.array(D["replaced"]); private = np.array(D["private"]); total = D["living"] + replaced.sum() + private.sum()
    A = B.arch(0, H); parts = B.parts(); whole_bird = unary_union([parts[k] for k in ("left", "right", "body", "tail", "head")])
    unit = A.area / (total + 80)                                                              # the bill and the eye take the room of about 80 memories
    k = np.sqrt(D["living"] * unit / whole_bird.difference(parts["bill"]).area); fit = lambda g: scale(g, k, k, origin=(500, 960)); G = {n: fit(g) for n, g in parts.items()}; ex, ey, er = B.EYE; eye = fit(Point(ex, ey).buffer(er))
    lo, hi = 20, 80
    for _ in range(30): m = (lo + hi) / 2; lo, hi = (m, hi) if A.area - B.arch(m, H).area < private.sum() * unit else (lo, m)
    inner = B.arch(lo, H); print(f"one memory {unit:.1f} square units, bird scaled {k:.3f}, border {lo:.1f} wide")
    yy, xx = np.mgrid[0:H + 2 * PAD, 0:1000 + 2 * PAD]; X, Y = xx - PAD + .5, yy - PAD + .5; inside = lambda g: contains_xy(g, X.ravel(), Y.ravel()).reshape(X.shape)
    window, room, bill = inside(A), inside(inner), inside(G["bill"]); eyes = inside(eye); body = inside(unary_union([G[n] for n in ("left", "right", "body", "tail", "head")])) & ~bill & ~eyes; ground = room & ~body & ~bill & ~eyes
    bx, by = X[body], Y[body]; vx, vy = B.flow(500 + (bx - 500) / k, 960 + (by - 960) / k); ang = np.zeros(X.shape); ang[body] = np.arctan2(vy, vx)
    st = np.full(X.shape, 1.5); y0 = 960 + (Y - 960) / k; st = np.where(y0 > 640, 1.5 + np.clip((y0 - 640) / 260, 0, 1) * 1.9, st); st = np.where(inside(G["body"]) & ~inside(G["left"]) & ~inside(G["right"]), np.where(y0 > 1000, 2.6, 1.5), st); st = np.where(inside(G["head"]), 1.1, st); st = nd.gaussian_filter(st, 18)

    # ---- the topics: similar ones side by side --------------------------------------------------------------------------
    n = len(names); share = np.bincount(T, N, n); step = 3; sub = np.zeros_like(body); sub[::step, ::step] = True; sb = body & sub; sx, sy, sa, ss = X[sb], Y[sb], ang[sb], 1 + (st[sb] - 1) * .75; best = None
    for trial in range(6):
        S = seeds(sx, sy, n); lab, S, _ = cells(sx, sy, S, np.ones(n), sa, ss, 25); g = np.full(X.shape, -1); g[sb] = lab; g = g[::step, ::step]; touch = np.zeros((n, n))
        for a, b in ((g[1:], g[:-1]), (g[:, 1:], g[:, :-1])): m = (a != b) & (a >= 0) & (b >= 0); np.add.at(touch, (a[m], b[m]), 1); np.add.at(touch, (b[m], a[m]), 1)
        touch = np.minimum(touch, 40); score = lambda o: (touch * sim[np.ix_(o, o)]).sum(); o = rng.permutation(n); cur = score(o)
        for t in np.geomspace(6, .02, 9000): i, j = rng.integers(n, size=2); o[i], o[j] = o[j], o[i]; new = score(o); keep = new >= cur or rng.random() < np.exp((new - cur) / t); cur = new if keep else cur; o[i], o[j] = (o[i], o[j]) if keep else (o[j], o[i])
        S2 = np.empty_like(S); S2[o] = S; lab, S2, err = cells(sx, sy, S2, share, sa, ss, 90, grow=.35); g = np.full(X.shape, -1); g[sb] = lab; loose = 0
        for i in range(n): q, c = nd.label((g == i)[::step, ::step]); z = np.sort(np.bincount(q.ravel())[1:])[::-1]; loose += z[1:].sum()
        bad = loose / len(sx) + abs(err - 1).mean() * .5 - cur / touch.sum() * .4; print(f"  trial {trial}: loose {loose / len(sx):.3f} area error {abs(err - 1).mean():.3f} likeness {cur / touch.sum():.3f}")
        if best is None or bad < best[0]: best = (bad, S2)
    lab, S, err = cells(bx, by, best[1], share, ang[body], 1 + (st[body] - 1) * .75, 90, grow=.5); R = np.full(X.shape, -1); R[body] = lab; R = whole(R, body, range(n)); print("topic areas within", f"{abs(np.bincount(R[body], minlength=n) / (share / share.sum() * body.sum()) - 1).max():.1%}")

    # ---- the panes of each topic ---------------------------------------------------------------------------------------------
    L = np.full(X.shape, -1); worst = []
    for t in range(n):
        i = np.nonzero(T == t)[0]; m = R == t; px, py = X[m], Y[m]; S = seeds(px, py, len(i)); xy = np.array([panes[q]["xy"] for q in i]); q = lambda v: (v - v.mean(0)) / (v.std(0) + 1e-9); a, b = linear_sum_assignment(cdist(q(xy), q(S))); S = S[b]
        lab, S, err = cells(px, py, S, N[i], ang[m], st[m], 80, grow=.55); g = np.full(X.shape, -1); g[m] = i[lab]; g = whole(g, m, i); L[m] = g[m]; worst.append(abs(np.bincount(g[m] , minlength=len(panes))[i] / (N[i] / N[i].sum() * m.sum()) - 1).mean())
    print("pane areas off by", f"{np.mean(worst):.1%}", "on average")

    # ---- clear glass: replaced memories, oldest at the foot, in rays from the head ----------------------------------------------
    hx, hy = 500 + (482 - 500) * k, 960 + (345 - 960) * k; halo = 205 * k; base = len(panes); inhalo = np.hypot(X - hx, Y - hy) < halo; clear = []
    for ring in (0, 1):
        m = ground & (inhalo if ring else ~inhalo); cnt = m.sum() / unit; c = round(cnt / 8.4); a = np.arctan2(Y - hy, X - hx); px, py = X[m], Y[m]; S = seeds(px, py, c); lab, S, err = cells(px, py, S, np.ones(c), a[m], np.full(m.sum(), 1.25 if ring else 1.9, float), 45, grow=.5)
        g = np.full(X.shape, -1); g[m] = base + len(clear) + lab; g = whole(g, m, range(base + len(clear), base + len(clear) + c)); L[m] = g[m]; clear += [(ring, S[q, 1]) for q in range(c)]
    order = np.argsort([-y for _, y in clear]); z = np.repeat(np.arange(len(replaced)), replaced); cut = np.array_split(z, len(clear)); gone = [None] * len(clear)
    for q, c in zip(order, cut): gone[q] = np.bincount(c, minlength=len(replaced)).tolist()

    # ---- the border: private memories, block by block, oldest at the foot --------------------------------------------------------
    m = window & ~room; mid = np.array(B.arch(lo / 2, H).exterior.coords); line = LineString(mid); foot = line.project(Point(500, H - lo / 2)); from shapely import points, line_locate_point; s = (line_locate_point(line, points(X[m], Y[m])) - foot) % line.length; blocks = 150; b0 = base + len(clear); block = np.minimum(blocks - 1, (s / line.length * blocks).astype(int)); L[m] = b0 + block
    up = np.argsort(np.minimum(np.arange(blocks), blocks - 1 - np.arange(blocks)), kind="stable"); z = np.array_split(np.repeat(np.arange(len(private)), private), blocks); priv = [None] * blocks
    for q, c in zip(up, z): priv[q] = np.bincount(c, minlength=len(private)).tolist()
    BILL, EYE = b0 + blocks, b0 + blocks + 1; upper = inside(scale(G["bill"], 1, 1)); L[bill] = BILL; L[eyes] = EYE
    for i in range(EYE + 1):                                                                 # crumbs again, now that everything is in place
        q, c = nd.label(L == i)
        if c > 1 and i != BILL: z = np.bincount(q.ravel()); z[0] = 0; L[(q > 0) & (q != z.argmax())] = -2
    if (L == -2).any(): idx = nd.distance_transform_edt(L < 0, return_distances=False, return_indices=True); h = L == -2; L[h] = L[idx[0], idx[1]][h]

    # ---- trace --------------------------------------------------------------------------------------------------------------------
    kind = lambda i: "out" if i < 0 else "mem" if i < base else "gone" if i < b0 else "priv" if i < BILL else "bill" if i == BILL else "eye"
    chains = []
    for a, b, P in trace(L):
        ka, kb = kind(a), kind(b); pair = {ka, kb}; s = 5 if pair <= {"mem"} else 1.6 if "eye" in pair or "bill" in pair else 2.6 if "mem" in pair else 4 if pair <= {"gone"} else 2.2
        w = 7 if "out" in pair else 6 if "mem" in pair and len(pair) > 1 and "eye" not in pair else 5 if "priv" in pair and len(pair) > 1 else 3.4 if "eye" in pair or "bill" in pair else (4.4 if T[a] != T[b] else 1.9) if pair == {"mem"} else 2.6 if pair == {"priv"} else 1.5
        if pair == {"gone"} and clear[a - base][0] != clear[b - base][0]: w = 3
        Q = smooth(P - PAD, s); Q = np.array(LineString(Q).simplify(.3).coords) if len(Q) > 2 else Q; chains.append((a, b, w, Q))
    by = {}
    for a, b, w, Q in chains: by.setdefault(a, []).append(Q); by.setdefault(b, []).append(Q)
    polys = {}; lost = 0
    for i in range(EYE + 1):
        ps = [p for p in polygonize([LineString(q) for q in by.get(i, []) if len(q) > 1])]; mask = np.argwhere(L == i)
        ps = [p for p in ps if p.area > 2 and p.representative_point().is_valid and L[int(np.clip(p.representative_point().y + PAD, 0, L.shape[0] - 1)), int(np.clip(p.representative_point().x + PAD, 0, L.shape[1] - 1))] in (i,)] or ps
        if not ps: lost += 1; continue
        polys[i] = max(ps, key=lambda p: p.area) if i != BILL else ps
    print(len(panes), "coloured panes,", len(clear), "clear,", blocks, "in the border,", len(chains), "strips of lead; lost", lost)
    area = np.array([polys[i].area for i in range(base) if i in polys]); print("memory density of the panes: spread", f"{(area / N[[i for i in range(base) if i in polys]]).std() / unit:.1%}")

    # ---- write -------------------------------------------------------------------------------------------------------------------------
    V, I, info = [], [], []
    def add(p, rec):
        ring = np.array(p.exterior.coords)[:-1]; first = len(V); V.extend([[x, y, len(info)] for x, y in ring]); I.extend((earcut.triangulate_float64(ring, np.array([len(ring)], np.uint32)) + first).tolist()); c = p.representative_point(); info.append({**rec, "x": round(p.centroid.x), "y": round(p.centroid.y), "v": [first, len(ring)]})
    for i, p in enumerate(panes):
        if i in polys: q = polys[i]; add(q, {"k": 0, "t": p["t"], "n": p["n"], "m": p["m"], "c": p["c"]})
    for i, (ring, _) in enumerate(clear):
        if base + i in polys: add(polys[base + i], {"k": 1, "halo": ring, "n": sum(gone[i]), "m": gone[i]})
    for i in range(blocks):
        if b0 + i in polys: add(polys[b0 + i], {"k": 2, "n": sum(priv[i]), "m": priv[i], "b": i})
    for p in polys[BILL]: add(p, {"k": 3})
    add(polys[EYE], {"k": 4})
    jewels = []; top = sorted((i for i in range(base) if i in polys), key=lambda i: -panes[i]["c"])[:46]
    from shapely import maximum_inscribed_circle
    for i in top: c = maximum_inscribed_circle(polys[i], tolerance=.5); x, y = c.coords[0]; r = c.length; jewels.append([round(x, 1), round(y, 1), round(min(r * .74, 5 + 1.05 * np.sqrt(panes[i]["c"])), 1), i])
    q = lambda a, t: base64.b64encode(np.asarray(a, t).tobytes()).decode(); V = np.array(V); lead = []; ends = []
    for a, b, w, Q in chains: lead.extend(np.round((Q + 20) * 32).astype(int).ravel().tolist()); ends.append([len(Q), round(w * 10), a if a < base else -1, b if b < base else -1])
    tops = [[round(float(np.average([r[c] for r in info if r["k"] == 0 and r["t"] == t], weights=[r["n"] for r in info if r["k"] == 0 and r["t"] == t]))) for c in "xy"] for t in range(n)]
    json.dump({"w": 1000, "h": H, "topics": [{"name": names[t], "n": int(share[t]), "x": tops[t][0], "y": tops[t][1]} for t in range(n)], "months": D["months"], "living": int(D["living"]), "replaced": int(replaced.sum()), "private": int(private.sum()), "unit": round(unit, 2), "halo": [round(hx), round(hy), round(halo)], "eye": [round(eye.centroid.x, 1), round(eye.centroid.y, 1), round(er * k, 1)],
        "pos": q(np.round((V[:, :2] + 20) * 32), "<u2"), "pane": q(V[:, 2], "<u2"), "tri": q(I, "<u2" if len(V) < 65536 else "<u4"), "lead": q(lead, "<u2"), "ends": q(ends, "<i2"), "panes": info, "jewels": jewels}, open(out, "w"), separators=(",", ":"))
    import os; print("vertices", len(V), "triangles", len(I) // 3, "file", os.path.getsize(out) // 1024, "KB")
    if preview:
        from PIL import Image, ImageDraw; f = 1.4; im = Image.new("RGB", (int(1000 * f), int(H * f)), "#15161c"); d = ImageDraw.Draw(im); import colorsys
        for r in info:
            a, m = r["v"]; pts = [(x * f, y * f) for x, y, _ in V[a:a + m]]; h = rng.random(); col = {0: lambda: colorsys.hsv_to_rgb(.45 + .4 * ((r["t"] * .381) % 1), .75, .5 + .3 * h), 1: lambda: (.97, .86 + .1 * h, .62) if r["halo"] else (.86 + .08 * h, .9, .86), 2: lambda: (.45 + .2 * h, .1, .12), 3: lambda: (.12, .12, .2), 4: lambda: (1, .7, .1)}[r["k"]](); d.polygon(pts, fill=tuple(int(255 * c) for c in col))
        for a, b, w, Q in chains: d.line([(x * f, y * f) for x, y in Q], fill="#0b0b10", width=max(1, round(w * f)), joint="curve")
        for x, y, r, _ in jewels: d.ellipse([(x - r) * f, (y - r) * f, (x + r) * f, (y + r) * f], fill="#e8452c", outline="#0b0b10", width=2)
        im.save(preview)

if __name__ == "__main__": main(*sys.argv[1:])
