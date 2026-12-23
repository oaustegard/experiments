"""Finds the places in the two detailed squares where the drawn ground leaves the level of a road, and meshes the ground there anew. Needs AREA=region, grade.py and the
published files of both squares; writes terrain.bin.gz and height.bin.gz in place, and work/region/hero_lines.pkl, the ground along their edges, which cells.py joins on to.

  python3 mend.py          a second run finds nothing left to do. Run it again after low.py, which adds the mouths of the underpasses"""
import json, multiprocessing, pickle, sys
from concurrent import futures
import numpy as np, shapely, triangle
from scipy import ndimage as ni
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Polygon, box
import cells, export, grade, region
from trim import unpack, join, raster
from common import *
OFF, ROOM = .12, 6.         # metres: how far from the road's level is wrong, and how far around such a place the ground is meshed anew
VERGE = grade.VERGE

def weld(name, a, m):
    """All ground triangles of a square with shared corners, and the tile of each."""
    P = join(a["p"], "<i2").reshape(3, -1).T; I = join(a["i"], "<i4"); V, N, F, L = [], [], [], []; n = 0
    for k, (l, ox, oy, oz, s, v0, vc, i0, ic, *_) in enumerate(m["tiles"]): V.append(P[v0:v0 + vc] * s + [ox, oy, oz]); N.append(a["n"][:, v0:v0 + vc].T / 127.); F.append(np.cumsum(I[i0:i0 + ic]).reshape(-1, 3) + n); L.append(np.full(ic // 3, k)); n += vc
    V, N, F, L = np.vstack(V), np.vstack(N), np.vstack(F), np.concatenate(L); pair = cKDTree(V[:, :2]).query_pairs(.03, output_type="ndarray"); pair = pair[np.abs(V[pair[:, 0], 2] - V[pair[:, 1], 2]) < .05]; root = np.arange(len(V))
    for x, y in pair[np.lexsort(pair.T)]: root[y] = root[x]
    return V, N, root[root][F], L
def ask(V, F, q):
    """Height of the ground at the places q, the highest where triangles lie over each other."""
    t = V[F]; i, k = shapely.STRtree(shapely.polygons(t[:, :, :2])).query(shapely.points(q), predicate="intersects"); a, b, c = t[k, 0], t[k, 1], t[k, 2]; x, y = q[i].T; d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); d = np.where(np.abs(d) < 1e-9, 1e-9, d)
    u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d; z = np.full(len(q), np.nan); np.fmax.at(z, i, u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2]); return z
def lanes(rects, D):
    """Places every metre along every levelled road and five across it, with the level; not below or on a bridge."""
    G = cells.G["grade"]; U = shapely.union_all([box(*b) for b in rects]); out = []; shapely.prepare(U); shapely.prepare(D)
    for q in G.pieces(U.bounds):
        d = np.gradient(q[:, :2], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        for o in (-1, -.5, 0, .5, 1): out.append(np.column_stack([q[:, 0] - d[:, 1] * o * q[:, 3], q[:, 1] + d[:, 0] * o * q[:, 3], q[:, 2]]))
    P = np.vstack(out); P = P[shapely.contains_xy(U.buffer(-.05), *P[:, :2].T) & ~shapely.contains_xy(D, *P[:, :2].T)]; return P[np.abs(G.level(P[:, :2]) - P[:, 2]) < .02]

def area(name):
    out = WEB / "data" if name == "bergen" else WEB / "data" / name; export.OUT = out; rects = region.HERO[name]; U = shapely.union_all([box(*b) for b in rects]); rim = U.exterior; G = cells.G["grade"]
    a, m = unpack(out / "terrain.bin.gz"); V, N, F, L = weld(name, a, m); S = json.loads((out / "scene.json").read_text())
    D = [LineString(np.array(b["p"])[:, :2]).buffer(b["w"] / 2 + 1.5, cap_style="flat").union(LineString(np.array(b["p"])[:, :2]).buffer(24 if b.get("walls") else .01)) for b in S["bridges"]] + [LineString(np.array(d["p"])[:, :2]).buffer(max(abs(v) for q in d["sections"].values() for v in q["edges"]) + 1.5, cap_style="flat") for d in S.get("spans", [])]; D = shapely.union_all(D or [shapely.Point(1e6, 1e6).buffer(1)])
    road = lanes(rects, D); z = ask(V, F, road[:, :2]); off = np.abs(z - road[:, 2]); high = road[:, 2] - z > 4.5        # so far above the ground a road runs on a bridge that the map does not name
    bad = (off > OFF) & ~high; print(name, f"{len(road) / 5e3:.0f} km of road; off its level at {bad.mean() * 100:.2f}% of the places, by at most {off[bad].max() if bad.any() else 0:.2f} m; {int(high.sum())} places high above the ground", flush=True)
    if not bad.any(): return
    zone = shapely.union_all(shapely.points(road[bad, :2]).tolist()).buffer(ROOM, quad_segs=3); zone = shapely.difference(zone, D); T = shapely.polygons(V[F][:, :, :2]); cut = shapely.STRtree(T).query(zone, predicate="intersects"); gone = np.zeros(len(F), bool); gone[cut] = True; f = F[gone]; hole = shapely.union_all(T[gone]); shapely.prepare(hole)
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, c = np.unique(e, axis=0, return_counts=True); edge = u[c == 1]
    # the edge of the square may get vertices of its own where a road crosses it; every other border of the hole stays as it is
    onrim = lambda q: shapely.dwithin(rim, shapely.points(q), .02); free = onrim(V[edge[:, 0], :2]) & onrim(V[edge[:, 1], :2]) & onrim(V[edge].mean(1)[:, :2]); add = []; seg = [edge[~free]]; used = np.unique(f); kept = np.zeros(len(V), bool); kept[np.unique(edge)] = True
    new, nz = [], []
    for p, q in edge[free]:
        l = float(np.hypot(*(V[q] - V[p])[:2])); k = np.arange(.5, l - .25, .5); x = V[p, :2] + (V[q] - V[p])[:2] * (k / l)[:, None]
        if len(k): b = G.beside(x); x = x[np.abs(b - VERGE) < 1.2] if len(x) else x
        ids = [p] + [len(V) + len(new) + i for i in range(len(x))] + [q]; new += list(x); nz += list(V[p, 2] + (V[q, 2] - V[p, 2]) * np.hypot(*(x - V[p, :2]).T) / l) if len(x) else []; seg.append(np.column_stack([ids[:-1], ids[1:]]))
    nrim = len(new)
    # inside the hole: the old vertices beside the roads, and a grid on them
    b = G.beside(V[used, :2]); lev = G.level(V[used, :2]); old = used[~kept[used] & ((b > VERGE + 1.) | np.isfinite(lev) & (np.abs(lev - V[used, 2]) < .02))]; P = road[shapely.contains_xy(hole, *road[:, :2].T)]
    kerb = cells.kerbside(hole.bounds, None); kerb = kerb[shapely.contains_xy(hole, *kerb[:, :2].T) & ~shapely.contains_xy(D, *kerb[:, :2].T)]; P = P[cKDTree(road[bad, :2]).query(P[:, :2])[0] < 2.5]; W = np.vstack([kerb, P[:, :3]]); border = shapely.multilinestrings([shapely.linestrings(V[edge][:, :, :2])])[0]; shapely.prepare(border)
    W = W[~shapely.dwithin(border, shapely.points(W[:, :2]), .3)]; W = W[cKDTree(V[old, :2]).query(W[:, :2])[0] > .4] if len(old) else W; dead = np.zeros(len(W), bool)
    for i, j in sorted(cKDTree(W[:, :2]).query_pairs(1.4)): dead[j] |= not dead[i]
    W = W[~dead]; seg = np.vstack(seg); look = road[shapely.contains_xy(hole, *road[:, :2].T) & ~high]; new0, nz0 = new, nz
    for turn in range(12):       # mesh the hole, look along the roads in it, and put a vertex where the ground still leaves their level
        allv = np.vstack([V[:, :2], np.array(new0 + list(W[:, :2]))]); zz = np.r_[V[:, 2], nz0, W[:, 2]]; ids = np.unique(np.r_[old, seg.ravel(), np.arange(len(V), len(allv))]); at = -np.ones(len(allv), int); at[ids] = np.arange(len(ids))
        t = triangle.triangulate(dict(vertices=allv[ids], segments=at[seg]), "p"); assert len(t["vertices"]) == len(ids), "edges cross"; g = t["triangles"]; pts = t["vertices"]; g = g[shapely.contains_xy(hole, *pts[g].mean(1).T)]; x, y = pts[g[:, 1]] - pts[g[:, 0]], pts[g[:, 2]] - pts[g[:, 0]]; ar = x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]; g = np.where((ar < 0)[:, None], g[:, ::-1], g)[np.abs(ar) > 1e-3]; g = ids[g]
        # levels: every vertex in the hole that stands on a road, on the edge of the square too
        r = G.level(allv[ids]); r[shapely.contains_xy(D, *allv[ids].T)] = np.nan; h = np.isfinite(r); zz[ids[h]] = np.maximum(r[h], .7)
        o = np.abs(np.nan_to_num(ask(np.column_stack([allv, zz]), g, look[:, :2]) - look[:, 2])); b = np.nonzero(o > OFF / 2)[0]; b = b[np.argsort(-o[b])]; q = look[b]; q = q[cKDTree(allv[ids]).query(q[:, :2])[0] > .3]
        if not len(q): break
        dead = np.zeros(len(q), bool)
        for a_, b_ in sorted(cKDTree(q[:, :2]).query_pairs(1.2)): dead[b_] |= not dead[a_]
        W = np.vstack([W, q[~dead]])
    new = new0 + list(W[:, :2]); new = new[:len(allv) - len(V)]; touched = np.zeros(len(allv), bool); touched[np.unique(g)] = True
    moved = np.nonzero(np.abs(zz[:len(V)] - V[:, 2]) > .01)[0]; hit = set(L[gone].tolist()) | set(L[np.isin(F, moved).any(1)].tolist())
    V = np.column_stack([allv, zz]); N = np.vstack([N, np.zeros((len(new), 2))]); home = shapely.STRtree(T[gone]).query_nearest(shapely.points(V[g].mean(1)[:, :2]), all_matches=False)[1]; F2 = np.vstack([F[~gone], g]); L2 = np.r_[L[~gone], L[gone][home]]
    w = np.cross(V[F2[:, 1]] - V[F2[:, 0]], V[F2[:, 2]] - V[F2[:, 0]]); w *= np.sign(w[:, 2:]); n = np.zeros((len(V), 3)); [np.add.at(n, F2[:, q], w) for q in range(3)]; n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; N[touched] = n[touched, :2]
    z2 = ask(V, F2, road[:, :2]); o2 = np.abs(z2 - road[:, 2])[~high]; print(f"  {gone.sum()} triangles out, {len(g)} in; now off at {(o2 > OFF).mean() * 100:.2f}% of the places, by at most {np.nanmax(o2):.2f} m; over 0.3 m at {(o2 > .3).sum()}"); q = road[~high][np.argsort(-np.nan_to_num(o2))[:6]]; print("  worst", q[:, :2].round(0).tolist())
    repack(out, a, m, V, N, F2, L2, hit)
    # the table of heights for walkers, where the ground is new
    A, M = unpack(out / "height.bin.gz"); c = M["core"]; h = np.cumsum(join(A["core"], "<i2").reshape(c["h"], c["w"]).astype(int), 1); x0, _, _, y1 = c["box"]; new = np.full(h.shape, np.nan); raster(V, g, float(x0), float(y1), float(c["res"]), new); k = np.isfinite(new) & (h > .5 * c["s"]); d = new[k] - h[k] / c["s"]; h[k] = np.round(np.maximum(new[k], .7) * c["s"]); A = dict(A)
    A["core"] = export.split(np.diff(h, axis=1, prepend=0).astype("i2")); print("  walking heights changed at", int((np.abs(d) > .05).sum()), "places, by up to", np.abs(d).max().round(2)); export.pack("height", A, M)
def repack(out, a, m, V, N, F2, L2, hit, more=None):
    """Write the ground again with the tiles `hit` made new from the triangles F2 of the tiles L2."""
    export.OUT = out
    # pack the tiles that changed
    T0 = m["tiles"]; P0 = join(a["p"], "<i2").reshape(3, -1).T; I0 = join(a["i"], "<i4"); pp, nn, ii, tt = [], [], [], []; nv = nt = 0
    for k, (l, ox, oy, oz, s, v0, vc, i0, ic, z0, z1) in enumerate(T0):
        if k not in hit: p, q, c = P0[v0:v0 + vc], a["n"].T[v0:v0 + vc], I0[i0:i0 + ic]; o = [ox, oy, oz]
        else: u, c = export.reorder(V, F2[L2 == k]); c = export.delta(c); v = V[u]; lo, hi = v.min(0), v.max(0); o = np.round((lo + hi) / 2, 2); s = max(.005, float((hi - lo).max()) / 2 / 32000); p = np.round((v - o) / s); q = np.clip(np.round(N[u] * 127), -127, 127); o = o.tolist(); z0, z1 = float(lo[2]), float(hi[2])
        pp.append(p.astype("i2")); nn.append(q.astype("i1")); ii.append(c.astype("i4")); tt.append([l, *o, s, nv, len(p), nt, len(c), z0, z1]); nv += len(p); nt += len(c)
    export.pack("terrain", dict(p=export.split(np.vstack(pp).T.copy().reshape(3, -1)), n=np.vstack(nn).T.copy(), i=export.split(np.concatenate(ii)), coast=a["coast"]), dict(m, tiles=tt, **(more or {})))
def slots(name):
    """The mouths of underpasses that low.py found in a square: a slot in the ground at each, and the ground around it on a half-metre grid."""
    Q = cells.G["low"].get(name, []); out = WEB / "data" if name == "bergen" else WEB / "data" / name; a, m = unpack(out / "terrain.bin.gz"); done = [tuple(q) for q in m.get("slots", [])]; Q = [q for q in Q if tuple(np.round(q["p"], 1)) not in done]; print(name, len(Q), "mouths to cut")
    if not Q: return
    V, N, F, L = weld(name, a, m); A, MH = unpack(out / "height.bin.gz"); A = dict(A); c = MH["core"]; h = np.cumsum(join(A["core"], "<i2").reshape(c["h"], c["w"]).astype(int), 1) / c["s"]; fine = MH.setdefault("fine", []); hit = set()
    for q in Q:
        T = shapely.polygons(V[F][:, :, :2]); clear = q["clear"]; cut = np.unique(shapely.STRtree(T).query(clear, predicate="intersects")); f = F[cut]; hole = shapely.union_all(T[cut]); hole = hole if hole.geom_type == "Polygon" else max(hole.geoms, key=lambda g: g.area); shapely.prepare(hole); shapely.prepare(clear)
        e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); u, n = np.unique(e, axis=0, return_counts=True); edge = u[n == 1]; edge = edge[np.hypot(*(V[edge[:, 0], :2] - V[edge[:, 1], :2]).T) > 1e-6]; old = np.unique(f); old = old[~shapely.contains_xy(clear, *V[old, :2].T) | np.isin(old, edge)]; k = len(V); r = q["rows"]; X = q["F"]; row = lambda j: np.column_stack([np.arange(r - 1), np.arange(1, r)]) + k + j * r
        V = np.vstack([V, X]); N = np.vstack([N, np.zeros((len(X), 2))]); ids = np.unique(np.r_[old, edge.ravel(), k + np.arange(len(X))]); at = -np.ones(len(V), int); at[ids] = np.arange(len(ids)); seg = np.vstack([edge, row(0), row(3), [[k, k + 3 * r], [k + r - 1, k + 4 * r - 1]]])
        t = triangle.triangulate(dict(vertices=V[ids, :2], segments=at[seg]), "p"); assert len(t["vertices"]) == len(ids), "edges cross"; g = t["triangles"]; p = t["vertices"]; mid = p[g].mean(1); g, mid = g[(ok := shapely.contains_xy(hole, *mid.T))], mid[ok]; x, y = p[g[:, 1]] - p[g[:, 0]], p[g[:, 2]] - p[g[:, 0]]; ar = x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]; g = np.where((ar < 0)[:, None], g[:, ::-1], g); g = g[np.abs(ar) > 1e-3]; mid = mid[np.abs(ar) > 1e-3]; inn = shapely.contains_xy(q["quad"], *mid.T); g = ids[g]; new = g[~inn]
        home = L[cut][shapely.STRtree(T[cut]).query_nearest(shapely.points(mid[~inn]), all_matches=False)[1]]; hit |= set(L[cut].tolist()) | set(home.tolist()); keep = np.ones(len(F), bool); keep[cut] = False; F = np.vstack([F[keep], new]); L = np.r_[L[keep], home]; near = np.unique(new)
        G = F[np.isin(F, near).any(1)]; w = np.cross(V[G[:, 1]] - V[G[:, 0]], V[G[:, 2]] - V[G[:, 0]]); w *= np.sign(w[:, 2:]); nr = np.zeros((len(V), 3)); [np.add.at(nr, G[:, j], w) for j in range(3)]; nr /= np.maximum(np.linalg.norm(nr, axis=1), 1e-9)[:, None]; N[near] = nr[near, :2]
        # half-metre heights: the drawn ground, with the cover on the slot
        b = clear.buffer(3).bounds; x0, y0, x1, y1 = int(np.floor(b[0])), int(np.floor(b[1])), int(np.ceil(b[2])), int(np.ceil(b[3])); gx, gy = np.meshgrid(np.arange(x0 + .25, x1, .5), np.arange(y1 - .25, y0, -.5)); p = np.column_stack([gx.ravel(), gy.ravel()]); z = ask(V, F, p); z = np.where(shapely.intersects_xy(q["quad"], *p.T), q["cap"], z); bad = ~np.isfinite(z)
        if bad.any(): z[bad] = ni.map_coordinates(h, [(c["box"][3] - p[bad, 1]) / c["res"] - .5, (p[bad, 0] - c["box"][0]) / c["res"] - .5], order=1, mode="nearest")
        A[f"f{len(fine)}"] = export.split(np.diff(np.round(z.reshape(gx.shape) * 50).astype(int), axis=1, prepend=0).astype("i2")); fine.append(dict(box=[x0, y0, x1, y1], res=.5, w=gx.shape[1], h=gx.shape[0], s=50)); done.append(tuple(np.round(q["p"], 1).tolist())); print("  ", np.round(q["p"]).tolist(), len(cut), "triangles out,", len(new), "in")
    repack(out, a, m, V, N, F, L, hit, dict(slots=done)); export.pack("height", A, MH)
def lanes(name):
    """Sets the lanes of the square's own cars and buses, in scene.json, on the ground as it is now drawn. Bridges keep their heights."""
    f = (WEB / "data" if name == "bergen" else WEB / "data" / name) / "scene.json"; S = json.loads(f.read_text()); V, N, F, L = weld(name, *unpack(f.parent / "terrain.bin.gz")); D = [LineString([p[:2] for p in b["p"]]).buffer(b["w"] / 2 + 2) for b in S["bridges"] if len(b["p"]) > 1] + [LineString([p[:2] for p in b["p"]]).buffer(16) for b in S.get("spans", [])]
    no = shapely.union_all(D); shapely.prepare(no); m = []
    for r in S["roads"] + S["bus"]:
        p = np.array(r["p"], float); z = ask(V, F, p[:, :2]); d = z - p[:, 2]; ok = np.isfinite(d) & (np.abs(d) < 3) & (np.abs(d) > .05) & ~shapely.contains_xy(no, *p[:, :2].T); m.append(d[ok]); r["p"] = [[*q[:2], round(float(h), 2), *q[3:]] if k else q for q, h, k in zip(r["p"], z, ok)]
    m = np.concatenate(m); f.write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); print(name, len(m), "points of the lanes moved, by up to", np.abs(m).max().round(2) if len(m) else 0)
def both(name): area(name); slots(name); lanes(name)
def edges():
    """The ground along the edges of the squares, as cells.py wants it."""
    out = []
    for name, rects in region.HERO.items():
        a, m = unpack((WEB / "data" if name == "bergen" else WEB / "data" / name) / "terrain.bin.gz"); P = join(a["p"], "<i2").reshape(3, -1).T; V = np.vstack([P[v0:v0 + vc] * s + [ox, oy, oz] for _, ox, oy, oz, s, v0, vc, *_ in m["tiles"]]); ring = np.array(shapely.union_all([box(*b) for b in rects]).exterior.coords)
        for p, q in zip(ring[:-1], ring[1:]):
            ax = 0 if abs(p[0] - q[0]) < 1e-6 else 1; c = p[ax]; lo, hi = sorted((p[1 - ax], q[1 - ax])); v = V[(np.abs(V[:, ax] - c) < .02) & (V[:, 1 - ax] > lo - .03) & (V[:, 1 - ax] < hi + .03)]
            if not len(v): continue
            v = v[np.argsort(v[:, 1 - ax])]; k = np.r_[True, np.diff(v[:, 1 - ax]) > .04]; out.append((ax, float(c), v[k, 1 - ax], v[k, 2]))
    pickle.dump(out, open(WORK / "hero_lines.pkl", "wb")); print("edges", sum(len(l[2]) for l in out), "vertices")
if __name__ == "__main__":
    cells.ready()
    with futures.ProcessPoolExecutor(2, mp_context=multiprocessing.get_context("fork")) as p: list(p.map(both, sys.argv[1:] or region.HERO))
    edges()
