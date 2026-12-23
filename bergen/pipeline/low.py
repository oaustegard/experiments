"""Underpasses of the whole region and both detailed squares. Needs AREA=region and cells.py features.

  python3 low.py patch     work/region/patch.pkl: where the terrain model has the bridge over an underpass cut away, the road surface from the surface model. Before grade.py
  python3 low.py           work/region/low.pkl: the mouths, which cells.py and mend.py cut into the ground, and data/low.json: floors, walls and ceilings for the page. After grade.py

The map says which ways run in a tunnel or a layer below the ground; the 1 m terrain model shows both ends of them as a step up of 1.5 m or more within 2.5 m. A passage whose ends
all show that step is opened: the ground stays as it is on top, a slot is cut in it at each mouth, and the passage is hung below. Longer tunnels (LONG) stay closed. The three
passages of underpass.py are left as they are. Counts go to results/low.json."""
import collections, json, pickle, sys
import numpy as np, shapely, triangle
from scipy import ndimage as ni, sparse
from scipy.sparse.linalg import spsolve
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon, box
import cells, grade, grid, osm, region
from ground import WID, FOOT, is_lowered
from common import *
C = cells.C; LONG = 130; DONE = {466694883, 29073223, 81084998}
LID, HEAD, ROOM = .45, dict(car=(3., 4.7, 2.), foot=(2.2, 2.7, 1.7)), 8         # thickness of the cover; headroom wanted, given at most and accepted; metres around a crossing where the cut-away road is put back
R1 = lambda v, n=2: np.round(np.asarray(v, float), n).tolist()
GR = {}
def surf(q, k="dtm"):
    """The survey at the places q; NaN where there is no cell."""
    q = np.atleast_2d(q); out = np.full(len(q), np.nan); c = np.floor(q / C).astype(int)
    for i, j in np.unique(c, axis=0):
        if (i, j, k) not in GR: w = (i * C - 16, j * C - 16, i * C + C + 16, j * C + C + 16); GR[i, j, k] = grid.Grid(cells.fill(cells.raw(k, w)), w, 1) if (RAW / f"dtm_{i}_{j}.npy").exists() else None
        m = (c == [i, j]).all(1)
        if GR[i, j, k] is not None: out[m] = GR[i, j, k].at(*q[m].T)
    return out
def top(q):
    """The ground on top, with the roads at their own level."""
    z = surf(q); r = cells.G["grade"].level(np.atleast_2d(q)); k = np.isfinite(r) & (np.abs(r - z) < 1.5); return np.where(k, r, z), k
def zone(q):
    for n, bs in region.HERO.items():
        if any(b[0] <= q[0] <= b[2] and b[1] <= q[1] <= b[3] for b in bs): return n
    i, j = int(q[0] // C), int(q[1] // C); return f"{i}_{j}" if (WEB / "data" / "region" / f"{i}_{j}.bin.gz").exists() else None
def along(c, s):
    """Places s metres along the line c, straight on beyond its end."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; k = np.r_[True, np.diff(d) > 1e-6]; c, d = c[k], d[k]; s = np.asarray(s, float); q = np.column_stack([np.interp(s, d, c[:, 0]), np.interp(s, d, c[:, 1])]); m = s > d[-1]; q[m] = c[-1] + ((c[-1] - c[-2]) / (d[-1] - d[-2])) * (s[m] - d[-1])[:, None]; return q
def ways():
    """The networks of lowered ways, each with its open ends, and the ways above and beside them."""
    L, H = [], []
    for e, t, c in osm.lines("way"):
        h = t.get("highway"); w = (e["id"], t, np.asarray(c, float)[:, :2], e["nodes"])
        if t.get("railway") in ("rail", "light_rail", "tram") and not h: H.append(w); continue
        if (h not in WID and h not in FOOT) or t.get("area") == "yes" or t.get("indoor") == "yes": continue
        (L if is_lowered(t) and t.get("tunnel") != "building_passage" and h != "steps" and w[0] not in DONE else H).append(w)
    L = [w for w in L if zone(w[2][len(w[2]) // 2])]; up = {}; find = lambda a: a if up.setdefault(a, a) == a else find(up[a])
    for i, _, _, n in L:
        for k in n: up[find(k)] = find(-i)
    N = collections.defaultdict(list); [N[find(-w[0])].append(w) for w in L]; go = collections.defaultdict(list)
    for w in H:
        if "highway" in w[1]: go[w[3][0]].append(w[2]); go[w[3][-1]].append(w[2][::-1])
    T = shapely.STRtree([LineString(w[2]) for w in H]); out = []
    for ws in N.values():
        use = collections.Counter(k for w in ws for k in w[3]); E = []
        for w in ws:
            for k in (0, -1):
                if use[w[3][k]] > 1: continue
                c = w[2] if k == 0 else w[2][::-1]; d = c[1] - c[0]; d /= np.hypot(*d); on = [(-(v[1] - v[0]) @ d / np.hypot(*(v[1] - v[0])), n) for n, v in enumerate(go[w[3][k]])]; b = max(on, default=(0, 0)); E.append(dict(w=w[0], k=k, c=c, out=go[w[3][k]][b[1]] if b[0] > .3 else np.array([c[0], c[0] - d * 20])))
        over = []
        for w in ws:
            l = LineString(w[2])
            for j in T.query(l, predicate="intersects"):
                p = shapely.get_coordinates(l.intersection(LineString(H[j][2])))[0]
                if min(np.hypot(*(p - w[2][0])), np.hypot(*(p - w[2][-1]))) > .3: over.append((H[j], p))
        out.append(dict(ways=ws, ends=E, over=over, car=any(w[1]["highway"] in WID for w in ws), long=max(LineString(w[2]).length for w in ws)))
    return out
def step(e, most):
    """Where the ground rises at an end of a passage: metres from the end of the way, inward, and the height before the step."""
    s = np.arange(0, min(24, most) + .1, .5); t = np.arange(.5, 14.1, .5); S = np.r_[-t[::-1], s]; q = np.vstack([along(e["out"], t)[::-1], along(e["c"], s)]); z = surf(q)
    if not np.isfinite(z).all(): return None
    j = [i for i in range(len(z) - 5) if z[i + 5] - z[i] > 1.5]
    if not j: return None
    i = min(j, key=lambda i: abs(S[i] + 1)); lo = float(np.median(z[max(0, i - 4):i + 1])); n = i
    while n + 1 < len(z) and z[n + 1] < lo + .3: n += 1
    return float(S[n]), lo

def patch():
    cells.G["patch"] = []; out = []; N = [n for n in ways() if n["long"] <= LONG]
    for n in N:
        P = []
        for w, p in n["over"]:
            if w[1].get("bridge") not in (None, "no") or w[1].get("highway") not in {**WID, **FOOT}: continue
            l = LineString(w[2]); s = l.project(Point(p)); far = lambda sg: np.nanmax(surf(np.array([l.interpolate(np.clip(s + sg * d, 0, l.length)).coords[0] for d in (6, 9, 12, 16, 20)]))); a, b = far(-1), far(1); z = surf(p)[0]; r = surf(p, "dom")[0]
            if z < min(a, b) - .8 and z + .5 < r < max(a, b) + 1.5: P.append((l, w[1], max(a, b) + .8))
        if not P: continue
        low = shapely.union_all([LineString(w[2]) for w in n["ways"]]); g = shapely.union_all([l.buffer(({**WID, **FOOT}[t["highway"]]) / 2 + 1., cap_style="flat") for l, t, _ in P]).intersection(low.buffer(ROOM + 4)); b = g.bounds; w = tuple(int(v) for v in (np.floor(b[0]) - 3, np.floor(b[1]) - 3, np.ceil(b[2]) + 3, np.ceil(b[3]) + 3))
        z, f = cells.fill(cells.raw("dtm", w)), ni.percentile_filter(cells.fill(cells.raw("dom", w)), 35, 3); k = cells.burn([g], w) & (f > z + .3) & (f < z + 9); m = k & (f > max(h for _, _, h in P)); f = np.where(m, np.nan, f); f = np.where(m, cells.fill(np.where(k, f, np.nan)), f) if (k & ~m).any() else f; out.append((w, np.where(k, f, np.nan).astype("f4"))); print("put back", R1(low.centroid.coords[0], 0), sorted({t.get("name", t["highway"]) for _, t, _ in P}), int(k.sum()), "m2, up to %.1f m" % (f - z)[k].max(initial=0))
    pickle.dump(out, open(WORK / "patch.pkl", "wb")); print(len(out), "places")

def passage(n, near):
    """Floor, headroom and mouths of one network; a word instead when it cannot be opened."""
    kind = "car" if n["car"] else "foot"; want, most, least = HEAD[kind]; E = []
    for e in n["ends"]:
        r = step(e, n["long"]); 
        if r: E.append((e, *r))
    if len(E) < 2: return "flat"
    hw = lambda t: WID[t["highway"]] / 2 + .6 if t["highway"] in WID else max(1.3, FOOT[t["highway"]] / 2 + .3)
    half = {w[0]: hw(w[1]) for w in n["ways"]}
    if near < 9: m = max(half.values()); half = {k: min(v, max(1., v / (2 * m) * (near - .5) * 1.0 if near < 2 * m + .5 else v)) for k, v in half.items()}
    # the middle lines, from mouth to mouth
    line = {w[0]: w[2].copy() for w in n["ways"]}; M = []
    for e, s, lo in E:
        h = half[e["w"]]; c = e["c"]; full = LineString(c).length
        for _ in range(6):       # not under the road above: the cover has to begin beside it
            a = along(c, [max(s, 0)])[0] if s >= 0 else along(e["out"], [-s])[0]; b = along(c, [s + 1.])[0] if s + 1 >= 0 else along(e["out"], [-s - 1])[0]; d = (b - a) / np.hypot(*(b - a)); u = np.array([-d[1], d[0]]); q = np.array([a + d * x + u * o for x in (0, .5, 1) for o in (-h, 0, h)]); z, on = top(q)
            if not (on & (z > lo + 1.5)).any(): break
            s -= .5
        if s > full - 3: return "too short"
        v = line[e["w"]]; v = v if e["k"] == 0 else v[::-1]; l = np.r_[0, np.cumsum(np.hypot(*np.diff(v, axis=0).T))]; v = np.vstack([a, v[l > max(s, 0) + 1.2]]); line[e["w"]] = v if e["k"] == 0 else v[::-1]; M.append(dict(p=a, d=d, u=u, h=h, lo=lo, w=e["w"], k=e["k"]))
    # floor: even slopes between the mouths
    X, I, edge = [], {}, []; nodes = {}
    for w in n["ways"]:
        c = line[w[0]]; l = LineString(c); s = np.unique(np.r_[np.linspace(0, l.length, max(2, int(l.length) + 1)), [l.project(Point(v)) for v in c]]); ids = []
        for x in s:
            q = np.array(l.interpolate(x).coords[0]); k = tuple(np.round(q, 2))
            if k not in I: I[k] = len(X); X.append(q)
            ids.append(I[k])
        edge += [(a, b, half[w[0]]) for a, b in zip(ids[:-1], ids[1:]) if a != b]
    X = np.array(X); A = np.array([(a, b) for a, b, _ in edge]); g = 1 / np.maximum(np.hypot(*(X[A[:, 0]] - X[A[:, 1]]).T), .05); m = len(X); W = sparse.coo_matrix((np.r_[g, g], (np.r_[A[:, 0], A[:, 1]], np.r_[A[:, 1], A[:, 0]])), (m, m)).tocsr(); at = [int(np.hypot(*(X - q["p"]).T).argmin()) for q in M]; K = (sparse.diags(np.asarray(W.sum(1)).ravel() + 1e-9) - W).tolil(); r = np.zeros(m)
    for i, q in zip(at, M): K.rows[i], K.data[i] = [i], [1.]; r[i] = q["lo"]
    z = spsolve(K.tocsr(), r); dm = np.min([np.hypot(*(X - q["p"]).T) for q in M], 0); wide = np.zeros(m); [wide.__setitem__(i, max(wide[i], h)) for a, b, h in edge for i in (a, b)]
    # headroom: the usual height of the cover on each cross-section, counted from three metres inside, and the lowest place of the road above from the mouth on
    T = np.full(m, np.inf); t = np.zeros((m, 2)); [t.__setitem__(a, X[b] - X[a]) for a, b, _ in edge]; [t.__setitem__(b, X[b] - X[a]) for a, b, _ in edge if not t[b].any()]; t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
    Y, on = (np.array(v) for v in zip(*(top(X + np.column_stack([-t[:, 1], t[:, 0]]) * (o * wide)[:, None]) for o in (-1, -.5, 0, .5, 1)))); T = np.where(dm > 3, np.median(Y, 0), np.inf); T = np.minimum(T, np.where(on & (dm > .9) & (Y > z + 1.5), Y, np.inf).min(0))
    need = np.maximum(0, want + LID - (T - z)); sink = np.zeros(m)
    for i in np.nonzero(need > 0)[0]: sink = np.maximum(sink, need[i] - .1 * np.hypot(*(X - X[i]).T))
    z = z - np.minimum(sink, .12 * np.maximum(dm - .5, 0)); H = float(min(most, (T - z).min() - LID))
    if H < least: return f"only {H:.1f} m high"
    # the outline, its floor and which of its edges are walls
    deg = np.bincount(A.ravel(), minlength=m); L = [LineString(line[w[0]]).buffer(half[w[0]], cap_style="flat", join_style="mitre", mitre_limit=2.) for w in n["ways"]]; mid = [Point(X[i]).buffer(wide[i] * .999, quad_segs=6) for i in np.nonzero((deg > 2) | np.isin(np.arange(m), [I[tuple(np.round(line[w[0]][k], 2))] for w in n["ways"] for k in (0, -1)]) & ~np.isin(np.arange(m), at) & (deg == 2))[0]]
    U = shapely.union_all(L + mid).buffer(0); U = U if U.geom_type == "Polygon" else max(U.geoms, key=lambda g: g.area); U = U.simplify(.04).segmentize(3.); seg = np.array([[*X[a], *X[b]] for a, b, _ in edge]); V, S = [], []
    for ring in (U.exterior, *U.interiors): c = np.array(ring.coords)[:-1]; k = len(V); V += list(c); S += [(k + i, k + (i + 1) % len(c)) for i in range(len(c))]
    V = np.array(V); opt = dict(vertices=V, segments=np.array(S))
    if U.interiors: opt["holes"] = np.array([shapely.Polygon(r).representative_point().coords[0] for r in U.interiors])
    f = triangle.triangulate(opt, "p"); assert len(f["vertices"]) == len(V); F = f["triangles"]
    def level(q):
        a, b = seg[None, :, :2], seg[None, :, 2:]; v = b - a; s = np.clip(((q[:, None] - a) * v).sum(2) / np.maximum((v ** 2).sum(2), 1e-9), 0, 1); d = np.hypot(*np.moveaxis(a + v * s[..., None] - q[:, None], 2, 0)); k = d.argmin(1); r = np.arange(len(q)); return z[A[k, 0]] * (1 - s[r, k]) + z[A[k, 1]] * s[r, k]
    zf = level(V); shut = [(a, b) for a, b in S if not any(abs((V[a] - q["p"]) @ q["d"]) < .15 and abs((V[b] - q["p"]) @ q["d"]) < .15 and abs((V[a] - q["p"]) @ q["u"]) < q["h"] + .3 for q in M)]
    # the mouths: rows of vertices in front of the slot, along both its sides and behind it
    for q in M:
        o = np.linspace(-q["h"], q["h"], max(3, int(round(2 * q["h"] / .9)) + 1)); P = lambda s: q["p"] + q["d"] * s + q["u"] * o[:, None]; rows = []; roof = level(P(1.)) + H + LID
        for s in (0, -1.5, -3): v = P(s); y = np.full(len(o), q["lo"]) if s == 0 else np.clip(surf(v), q["lo"] - .12 * -s - .05, q["lo"] + .12 * -s + .05); rows.append(np.column_stack([v, y]))
        for s in range(1, 11):       # a road that crosses askew leaves one side of the passage without cover for some metres more
            v = P(s); y, on = top(v); y = np.where(on & (y > q["lo"] + 1.5), y, np.maximum(y, roof)); rows.append(np.column_stack([v, y]))
            if s > 2 and (top(P(s + 1.))[0] > roof - .1).all(): break
        flat = lambda s0, s1, g: Polygon([q["p"] + q["d"] * s + q["u"] * x for s, x in ((s0, -q["h"] - g), (s1, -q["h"] - g), (s1, q["h"] + g), (s0, q["h"] + g))])
        q.update(F=np.vstack(rows), rows=len(o), quad=flat(0, 1, 0), clear=flat(-3.6, s + .4, .75), cap=float(rows[3][:, 2].max()), ceil=q["lo"] + H)
    S = []       # where one can be: the middle lines, and two metres out of each mouth
    for a, b, h in edge: S.append([*X[a], z[a], *X[b], z[b], h])
    for q in M: S.append([*(q["p"] - q["d"] * 2), q["lo"], *q["p"], q["lo"], q["h"]])
    return dict(kind=kind, H=H, V=V, z=zf, F=F, shut=shut, M=M, S=S, U=U, z0=float(z.min()))
def thin(S):
    """Straight, even pieces of the middle line made one."""
    out = []
    for s in S:
        if out:
            a = out[-1]; v, w = np.subtract(a[3:6], a[:3]), np.subtract(s[3:6], s[:3]); l, m = np.hypot(*v[:2]), np.hypot(*w[:2])
            if np.allclose(a[3:5], s[:2], atol=.01) and a[6] == s[6] and l > 1e-3 and m > 1e-3 and abs(v[0] * w[1] - v[1] * w[0]) / l / m < .01 and v[:2] @ w[:2] > 0 and abs(v[2] / l - w[2] / m) < .01: out[-1] = [*a[:3], *s[3:6], a[6]]; continue
        out.append(list(s))
    return out
def main():
    cells.ready(); N = ways(); got, why = [], collections.Counter(); G = [shapely.union_all([LineString(w[2]) for w in n["ways"]]) for n in N]; T = shapely.STRtree(G); no = []
    for i, n in enumerate(N):
        k = "car" if n["car"] else "foot"
        if n["long"] > LONG: why[k, "long"] += 1; continue
        near = min([G[i].distance(G[j]) for j in T.query(G[i].buffer(9)) if j != i and N[j]["long"] <= LONG], default=99); r = passage(n, near); at = R1(G[i].centroid.coords[0], 0)
        if isinstance(r, str): why[k, r.split(" ")[0]] += 1; r != "flat" and no.append((at, k, r)); continue
        Z = [{zone(c) for c in q["clear"].exterior.coords} for q in r["M"]]
        if any(len(s) != 1 or None in s for s in Z): why[k, "border"] += 1; no.append((at, k, f"on the border of {Z}")); continue
        for q, s in zip(r["M"], Z): q["zone"] = s.pop()
        why[k, "open"] += 1; r["at"] = at; got.append(r)
    for a in no: print(*a)
    print({" ".join(k): v for k, v in sorted(why.items())}); D = [q for r in got for q in r["M"]]; J = []
    for r in got:
        o = np.floor(r["V"].min(0)); v = np.column_stack([r["V"] - o, r["z"]]); J.append(dict(k=r["kind"], o=o.astype(int).tolist(), h=round(r["H"], 2), v=np.round(v * 100).astype(int).ravel().tolist(), f=r["F"].ravel().tolist(), w=[int(x) for e in r["shut"] for x in e], m=[R1([*(q["p"] - o), np.arctan2(q["d"][1], q["d"][0]), q["h"], q["lo"], q["cap"]], 3) for q in r["M"]], s=[R1([s[0] - o[0], s[1] - o[1], s[2], s[3] - o[0], s[4] - o[1], s[5], s[6]]) for s in thin(r["S"])]))
    pickle.dump(D, open(WORK / "low.pkl", "wb")); f = WEB / "data" / "low.json"; f.write_text(json.dumps(J, separators=(",", ":"))); H = [r["H"] for r in got]; print(len(J), "passages,", len(D), "mouths in", len({q["zone"] for q in D}), "squares; headroom", np.percentile(H, [0, 10, 50, 100]).round(2), f"{f.stat().st_size / 1e3:.0f} kB")
    (ROOT / "results" / "low.json").write_text(json.dumps(dict(opened=len(J), opened_car=why["car", "open"], opened_foot=why["foot", "open"], mouths=len(D), closed={" ".join(k): v for k, v in sorted(why.items()) if k[1] != "open"}, headroom_m=R1(np.percentile(H, [0, 50, 100]))), indent=1) + "\n")
if __name__ == "__main__":
    if sys.argv[1:] == ["patch"]: cells.ready(False); patch()
    else: main()
