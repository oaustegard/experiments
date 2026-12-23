"""Cut the two detailed squares out of the files built by the other scripts: ground, walls and roofs outside them now come from cells.py.
The streets inside them are levelled as in the cells. Needs AREA=region, work/region/features.pkl and grade.pkl. Reads raw/hero/NAME/, copies of the files as export.py wrote them (made on the first run: delete them after a new export.py), and overwrites terrain.bin.gz, height.bin.gz,
buildings.bin.gz, scene.json, trees.bin.gz and mid.jpg of both areas. Writes work/region/hero_lines.pkl (the ground along the edges of the squares) and ring_colours.npy (house
colours around the centre of Bergen that were read off a photograph)."""
import gzip, json, multiprocessing, pickle, shutil
from concurrent import futures
import numba, numpy as np, shapely, triangle
from scipy.spatial import cKDTree
from shapely.geometry import LineString, box
import cells, export, grade, grid, region
from common import *
VERGE = grade.VERGE
SRC = ROOT / "raw" / "hero"

def unpack(p):
    raw = gzip.decompress(p.read_bytes()); n = int.from_bytes(raw[:4], "little"); h = json.loads(raw[4:4 + n])
    return {k: np.frombuffer(raw, t, int(np.prod(s)), 4 + n + o).reshape(s) for k, (t, s, o) in h["arrays"].items()}, h["meta"]
def join(a, t): return a.T.copy().view(t).ravel()        # byte planes back to numbers

def clip(V, N, F, L, lines):
    """Split every triangle that crosses one of the lines (axis, value) and lies near the squares, so that edges run exactly along them."""
    for ax, c in lines:
        d = V[:, ax] - c; d[np.abs(d) < 2e-3] = 0; s = np.sign(d)[F]; cross = (s.min(1) < 0) & (s.max(1) > 0); keep = F[~cross]; kl = L[~cross]; new, nl, vs, ns, at = [], [], [], [], {}
        def cut(a, b):
            k = (min(a, b), max(a, b))
            if k not in at:
                t = d[k[0]] / (d[k[0]] - d[k[1]]); p = V[k[0]] + (V[k[1]] - V[k[0]]) * t; p[ax] = c; at[k] = len(V) + len(vs); vs.append(p); ns.append(N[k[0]] + (N[k[1]] - N[k[0]]) * t)
            return at[k]
        for f, l in zip(F[cross], L[cross]):
            out = {-1: [], 1: []}
            for k in range(3):
                a, b = f[k], f[(k + 1) % 3]
                if d[a] <= 0: out[-1].append(a)
                if d[a] >= 0: out[1].append(a)
                if d[a] * d[b] < 0: m = cut(a, b); out[-1].append(m); out[1].append(m)
            for r in out.values():
                for k in range(1, len(r) - 1): new.append((r[0], r[k], r[k + 1])); nl.append(l)
        if vs: V, N = np.vstack([V, vs]), np.vstack([N, ns]); F = np.vstack([keep, np.array(new, int)]); L = np.concatenate([kl, nl]).astype(int)
    return V, N, F, L

def decks(name):
    """Bridges of the detailed squares, seen from above: the ground under them stays as it was."""
    S = json.loads((SRC / name / "scene.json").read_text()); return shapely.union_all([LineString(np.array(b["p"])[:, :2]).buffer(b["w"] / 2 + .2, cap_style="flat") for b in S["bridges"]] + [LineString(np.array(d["p"])[:, :2]).buffer(max(abs(v) for q in d["sections"].values() for v in q["edges"]) + .3, cap_style="flat") for d in S.get("spans", [])] + [shapely.Point(1e6, 1e6).buffer(1)])
def streets(name, V, N, F, L):
    """Give the ground vertices along both edges of every road, at the levels from grade.py, and take out what stood on the carriageway."""
    G = cells.G["grade"]; lo, hi = V[F.ravel(), :2].min(0), V[F.ravel(), :2].max(0); Q = G.pieces((*lo, *hi)); D = decks(name); shapely.prepare(D); zone = shapely.union_all([LineString(q[:, :2]).buffer(q[0, 3] + VERGE + 1.2) for q in Q]); T = shapely.polygons(V[F][:, :, :2]); shapely.prepare(zone); s = shapely.intersects(zone, T); f, rest = F[s], F[~s]
    ground = shapely.STRtree(T); W0 = V[F]
    def under_foot(q):      # the survey's ground at each place
        a, b = ground.query(shapely.points(q), predicate="intersects"); A, B, C = W0[b, 0], W0[b, 1], W0[b, 2]; x, y = q[a].T; d = (B[:, 1] - C[:, 1]) * (A[:, 0] - C[:, 0]) + (C[:, 0] - B[:, 0]) * (A[:, 1] - C[:, 1]); d = np.where(np.abs(d) < 1e-9, 1e-9, d); u = ((B[:, 1] - C[:, 1]) * (x - C[:, 0]) + (C[:, 0] - B[:, 0]) * (y - C[:, 1])) / d; v = ((C[:, 1] - A[:, 1]) * (x - C[:, 0]) + (A[:, 0] - C[:, 0]) * (y - C[:, 1])) / d; z = np.full(len(q), np.nan); z[a] = u * A[:, 2] + v * B[:, 2] + (1 - u - v) * C[:, 2]; return z
    k = np.nonzero((G.p[:, :2] > lo).all(1) & (G.p[:, :2] < hi).all(1) & (G.p[:, 5] < .5))[0]; k = k[G.p[k, 2] - under_foot(G.p[k, :2]) > 2.5]; G.p[k, 5] = 1; G.look()      # a road high above the ground is on a bridge
    # the edges of the patch stay: against untouched ground, along the shore and between the two levels of detail
    e = np.sort(np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]), 1); l = np.tile(L[s], 3); o = np.lexsort((e[:, 1], e[:, 0])); e, l = e[o], l[o]; same = np.r_[(e[1:] == e[:-1]).all(1), False]; twin = same & np.r_[l[1:] == l[:-1], False]; inner = twin | np.r_[False, twin[:-1]]; seg = np.unique(e[~inner], axis=0)
    used = np.unique(f); fixed = np.isin(used, seg); off = G.beside(V[used, :2]) > VERGE + 1.2; under = shapely.contains_xy(D, *V[used, :2].T); old = used[fixed | off | under]
    new, link = cells.kerbside((*lo, *hi), None, True); ok = ~shapely.contains_xy(D, *new[:, :2].T) & np.isfinite(G.level(new[:, :2], VERGE + .15)); ST = shapely.STRtree(shapely.linestrings(V[seg][:, :, :2])); near = np.zeros(len(new), bool); near[ST.query(shapely.points(new[:, :2]), predicate="dwithin", distance=.3)[0]] = True; near[cKDTree(V[old, :2]).query(new[:, :2])[0] < .25] = True; TT = shapely.STRtree(T[s]); inside = np.zeros(len(new), bool); inside[TT.query(shapely.points(new[:, :2]), predicate="intersects")[0]] = True; ok &= inside & ~near; link = (np.cumsum(ok) - 1)[link[ok[link].all(1)]] + len(old); new = new[ok]
    at = -np.ones(len(V), int); at[old] = np.arange(len(old)); P = np.vstack([V[old, :2], new[:, :2]]); link = np.unique(np.sort(link, 1), axis=0); link = link[link[:, 0] < link[:, 1]]
    line = shapely.linestrings(P[np.vstack([at[seg], link])]); a, b = shapely.STRtree(line).query(line, predicate="crosses"); link = np.delete(link, np.unique(np.maximum(a, b)[np.maximum(a, b) >= len(seg)]) - len(seg), 0)      # kerbs of two roads that cross stay open
    t = triangle.triangulate(dict(vertices=P, segments=np.vstack([at[seg], link])), "p"); more = t["vertices"][len(P):]
    if len(more): Z = np.vstack([V[old], new]); all_ = np.vstack([at[seg], link]); a, b = shapely.STRtree(shapely.linestrings(Z[all_][:, :, :2])).query_nearest(shapely.points(more), all_matches=False); q = Z[all_[b]]; new = np.vstack([new, np.column_stack([more, np.zeros(len(more))])]); u = np.clip(((more - q[:, 0, :2]) * (q[:, 1, :2] - q[:, 0, :2])).sum(1) / ((q[:, 1, :2] - q[:, 0, :2]) ** 2).sum(1), 0, 1); new[-len(more):, 2] = q[:, 0, 2] + (q[:, 1, 2] - q[:, 0, 2]) * u; P = t["vertices"]; print("  where edges cross:", len(more), "vertices", more[:3].round(1).tolist())
    g = t["triangles"]; c = P[g].mean(1); a, b = TT.query(shapely.points(c), predicate="intersects"); home = -np.ones(len(g), int); home[a] = b; g = g[home >= 0]; home = home[home >= 0]; x, y = P[g[:, 1]] - P[g[:, 0]], P[g[:, 2]] - P[g[:, 0]]; area = x[:, 0] * y[:, 1] - x[:, 1] * y[:, 0]; g = np.where((area < 0)[:, None], g[:, ::-1], g)[np.abs(area) > 2e-3]; home = home[np.abs(area) > 2e-3]
    ids = np.r_[old, len(V) + np.arange(len(new))]; V = np.vstack([V, new]); N = np.vstack([N, np.zeros((len(new), 2))]); lev = G.level(V[:, :2]); k = np.isfinite(lev) & ~shapely.contains_xy(D, *V[:, :2].T); V[k, 2] = np.maximum(lev[k], .7)
    F, L = np.vstack([rest, ids[g]]), np.r_[L[~s], L[s][home]]; w = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); w *= np.sign(w[:, 2:]); n = np.zeros((len(V), 3)); [np.add.at(n, F[:, q], w) for q in range(3)]; n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]; k = np.zeros(len(V), bool); k[len(V) - len(new):] = True; k |= np.isfinite(lev); N[k] = n[k, :2]
    print(name, "streets:", len(new), "vertices along the kerbs,", len(used) - len(old), "taken off the road, triangles", len(f), "->", len(g)); return V, N, F, L

@numba.njit
def raster(V, F, x0, y1, res, out):
    """The height of the triangles at the middle of each square of the table."""
    for a, b, c in F:
        ux, uy = V[b, 0] - V[a, 0], V[b, 1] - V[a, 1]; vx, vy = V[c, 0] - V[a, 0], V[c, 1] - V[a, 1]; d = ux * vy - uy * vx
        if abs(d) < 1e-6: continue
        X, Y = (V[a, 0], V[b, 0], V[c, 0]), (V[a, 1], V[b, 1], V[c, 1])
        for r in range(max(0, int((y1 - max(Y)) / res)), min(out.shape[0], int((y1 - min(Y)) / res) + 1)):
            for q in range(max(0, int((min(X) - x0) / res)), min(out.shape[1], int((max(X) - x0) / res) + 1)):
                px, py = x0 + (q + .5) * res - V[a, 0], y1 - (r + .5) * res - V[a, 1]; s = (px * vy - py * vx) / d; t = (ux * py - uy * px) / d
                if s >= -1e-6 and t >= -1e-6 and s + t <= 1 + 1e-6: out[r, q] = V[a, 2] + s * (V[b, 2] - V[a, 2]) + t * (V[c, 2] - V[a, 2])

def heights(name, V, F):
    """The table of heights that walkers and wheels use follows the levelled streets too, within 9 m of them."""
    a, m = unpack(SRC / name / "height.bin.gz"); q = m["core"]; h = np.cumsum(join(a["core"], "<i2").reshape(q["h"], q["w"]), 1, dtype="i2"); x0, _, _, y1 = q["box"]; new = np.full(h.shape, np.nan); raster(V, F, float(x0), float(y1), float(q["res"]), new)
    y, x = np.mgrid[:q["h"], :q["w"]]; p = np.column_stack([x0 + (x.ravel() + .5) * q["res"], y1 - (y.ravel() + .5) * q["res"]]); on = (cells.G["grade"].beside(p) < 9).reshape(h.shape) & np.isfinite(new) & (h > .5 * q["s"]); d = new[on] - h[on] / q["s"]
    h[on] = np.round(np.maximum(new[on], .7) * q["s"]); print(name, "heights moved at", int(on.sum()), "places, by", np.percentile(np.abs(d), [50, 95, 99.9]).round(2), "m"); export.pack("height", {**a, "core": export.split(np.diff(h, axis=1, prepend=0).astype("i2"))}, m)

def terrain(name, rects):
    a, m = unpack(SRC / name / "terrain.bin.gz"); P = join(a["p"], "<i2").reshape(3, -1).T; I = join(a["i"], "<i4"); V, N, F, L = [], [], [], []; n = 0
    U = shapely.union_all([box(*b) for b in rects]); x0, y0, x1, y1 = U.buffer(60).bounds
    for l, ox, oy, oz, s, v0, vc, i0, ic, *_ in m["tiles"]:
        if l > 1: continue
        v = P[v0:v0 + vc] * s + [ox, oy, oz]; f = np.cumsum(I[i0:i0 + ic]).reshape(-1, 3); c = v[f].mean(1); k = (c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > y0) & (c[:, 1] < y1); V.append(v); N.append(a["n"][:, v0:v0 + vc].T / 127.); F.append(f[k] + n); L.append(np.full(k.sum(), l)); n += vc
    V, N, F, L = np.vstack(V), np.vstack(N), np.vstack(F), np.concatenate(L)
    # vertices repeated along the borders of the packed tiles are one again
    _, first, inv = np.unique(np.round(V / .03).astype(int), axis=0, return_index=True, return_inverse=True); F = first[inv.ravel()][F]; at = np.arange(len(V)); m = cKDTree(V[first]).query_pairs(.05, output_type="ndarray"); m = np.sort(first[m], 1)[::-1]; at[m[:, 1]] = m[:, 0]; at = at[at]; F = at[at][F]; bad = (F[:, 0] == F[:, 1]) | (F[:, 1] == F[:, 2]) | (F[:, 0] == F[:, 2]); F, L = F[~bad], L[~bad]
    V, N, F, L = clip(V, N, F, L, sorted({(0, v) for b in rects for v in (b[0], b[2])} | {(1, v) for b in rects for v in (b[1], b[3])})); c = V[F].mean(1); k = shapely.contains_xy(U, c[:, 0], c[:, 1]); F, L = F[k], L[k]
    p, q = V[F[:, 1], :2] - V[F[:, 0], :2], V[F[:, 2], :2] - V[F[:, 0], :2]; e = np.abs(p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]); F, L = F[e > 1e-3], L[e > 1e-3]
    V, N, F, L = streets(name, V, N, F, L)
    lines = []; used = np.unique(F); ring = np.array(U.exterior.coords)
    for p, q in zip(ring[:-1], ring[1:]):
        ax = 0 if abs(p[0] - q[0]) < 1e-6 else 1; c = p[ax]; lo, hi = sorted((p[1 - ax], q[1 - ax])); k = used[(np.abs(V[used, ax] - c) < 5e-3) & (V[used, 1 - ax] > lo - .01) & (V[used, 1 - ax] < hi + .01)]
        if not len(k): continue
        # treetops were part of the ground outside the square: the edge goes back to bare ground
        w = (int(c) - 3, int(lo) - 2, int(c) + 3, int(hi) + 2) if ax == 0 else (int(lo) - 2, int(c) - 3, int(hi) + 2, int(c) + 3); h, _ = cells.height(w); z = np.maximum(grid.Grid(h, w, 1).at(V[k, 0], V[k, 1]), .7); r = cells.G["grade"].level(V[k, :2]); z = np.where(np.isfinite(r), np.maximum(r, .7), z); print(name, "edge", ax, c, len(k), "moved by %.1f m at most, %.2f on average" % (np.abs(z - V[k, 2]).max(), np.abs(z - V[k, 2]).mean())); V[k, 2] = z
        o = np.argsort(V[k, 1 - ax]); s, z = V[k, 1 - ax][o], z[o]; u = np.r_[True, np.diff(s) > .02]; lines.append((ax, float(c), s[u], z[u]))
    coast = a["coast"].astype("f8"); mid = (coast[:, :3] + coast[:, 3:]) / 2; coast = coast[shapely.contains_xy(U, mid[:, 0], mid[:, 1])]; D = decks(name)
    for q in (coast[:, :3], coast[:, 3:]): r = cells.G["grade"].level(q[:, :2]); r[shapely.contains_xy(D, *q[:, :2].T)] = np.nan; q[:, 2] = np.where(np.isfinite(r), np.maximum(r, .7), q[:, 2])      # the tops of the quays follow
    heights(name, V, F)
    # pack as export.py does
    cen = V[F].mean(1); size = np.array([400, 1000])[L]; key = L * 10**8 + np.floor((cen[:, 0] + 40000) / size).astype(int) * 10**4 + np.floor((cen[:, 1] + 40000) / size).astype(int); P, Nn, I, T = [], [], [], []; nv = ni = 0
    for k in np.unique(key):
        u, g = export.reorder(V, F[key == k]); v = V[u]; lo, hi = v.min(0), v.max(0); o = np.round((lo + hi) / 2, 2); s = max(.005, float((hi - lo).max()) / 2 / 32000)
        P.append(np.round((v - o) / s).astype("i2")); Nn.append(np.clip(np.round(N[u] * 127), -127, 127).astype("i1")); I.append(export.delta(g)); T.append([int(L[key == k][0]), *o.tolist(), s, nv, len(v), ni, g.size, float(lo[2]), float(hi[2])]); nv += len(v); ni += g.size
    export.pack("terrain", dict(p=export.split(np.vstack(P).T.reshape(3, -1)), n=np.vstack(Nn).T.copy(), i=export.split(np.concatenate(I)), coast=coast.astype("f4")), dict(tiles=T)); print(name, "triangles", ni // 3); return lines

def buildings(name, core):
    a, m = unpack(SRC / name / "buildings.bin.gz"); P = join(a["p"], "<i2").reshape(3, -1); I = join(a["i"], "<i4"); B = np.cumsum(join(a["b"], "<i4")); W = join(a["w"], "<i2").reshape(8, -1); Wb = np.cumsum(join(a["wb"], "<i4")); nb = len(a["zb"])
    lo, hi = np.full((nb, 2), 1e9), np.full((nb, 2), -1e9)
    for ox, oy, oz, v0, vc, i0, ic, w0, wc, *_ in m["tiles"]:
        for q in ((0, 1), (2, 3)): p = W[list(q), w0:w0 + wc].T / 80 + [ox, oy]; np.minimum.at(lo, Wb[w0:w0 + wc], p); np.maximum.at(hi, Wb[w0:w0 + wc], p)
    keep = (lo[:, 0] > core[0] - .15) & (lo[:, 1] > core[1] - .15) & (hi[:, 0] < core[2] + .15) & (hi[:, 1] < core[3] + .15); new = np.cumsum(keep) - 1; print(name, "buildings kept", keep.sum(), "of", nb)
    if name == "bergen": k = ~keep & (hi[:, 0] > -1e8); np.save(WORK / "ring_colours.npy", np.column_stack([(lo + hi)[k] / 2, a["wall"][:, k].T, a["roof"][:, k].T]))
    out = dict(p=[], i=[], b=[], w=[], wb=[]); T = []; nv = nt = nw = 0
    for ox, oy, oz, v0, vc, i0, ic, w0, wc, z0, z1 in m["tiles"]:
        f = np.cumsum(I[i0:i0 + ic]).reshape(-1, 3); b = B[v0:v0 + vc]; f = f[keep[b[f[:, 0]]]] if len(f) else f; kv = keep[b]; rm = np.cumsum(kv) - 1; kw = keep[Wb[w0:w0 + wc]]; v = P[:, v0:v0 + vc][:, kv]; w = W[:, w0:w0 + wc][:, kw]
        if not kw.any(): continue
        out["p"].append(v); out["i"].append(export.delta(rm[f])); out["b"].append(new[b[kv]]); out["w"].append(w); out["wb"].append(new[Wb[w0:w0 + wc][kw]]); T.append([ox, oy, oz, nv, v.shape[1], nt, f.size, nw, w.shape[1], z0, z1]); nv += v.shape[1]; nt += f.size; nw += w.shape[1]
    export.pack("buildings", dict(p=export.split(np.hstack(out["p"])), i=export.split(np.concatenate(out["i"])), b=export.split(export.delta(np.concatenate(out["b"]))), w=export.split(np.hstack(out["w"])), wb=export.split(export.delta(np.concatenate(out["wb"]))),
        **{k: a[k][..., keep] for k in ("zb", "zmin", "zt", "fh", "style", "wall", "roof")}), dict(tiles=T))

def drive(S, name):
    """Set the lines of cars, buses and trams, and the parked cars, on the levelled streets. Bridges keep their height, and so does all that is off the roads."""
    G = cells.G["grade"]; D = decks(name); shapely.prepare(D); far = []
    def lev(q): z = G.level(q[:, :2], .3); z[shapely.contains_xy(D, *q[:, :2].T)] = np.nan; return z
    for P in [r["p"] for r in S["roads"]] + [b["p"] for b in S["bus"]] + [t["p"] if isinstance(t, dict) else t for t in S["tram"]]:
        q = np.array(P, float); z = lev(q); s = np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))]; k = np.isfinite(z) & (np.abs(z - q[:, 2]) < 3)
        if not k.any(): continue
        # the shift fades out over 20 m where the line leaves the levelled road
        i = np.abs(s[:, None] - s[k][None]).argmin(1) if len(s) < 6000 else np.clip(np.searchsorted(s[k], s), 0, k.sum() - 1); d = (z[k] - q[k, 2]); q[:, 2] += d[i] * np.clip(1 - np.abs(s - s[k][i]) / 20, 0, 1); far.append(np.abs(d).max())
        for p, v in zip(P, q[:, 2]): p[2] = round(float(v), 2)
    c = np.array([p[:3] for p in S["parked"]], float); z = lev(c)
    for p, v in zip(S["parked"], z):
        if np.isfinite(v) and abs(v - p[2]) < 3: p[2] = round(float(v), 2)
    print(name, len(far), "lines set on the levelled streets, moved by up to", np.round(sorted(far)[-5:], 2), "m;", int(np.isfinite(z).sum()), "of", len(c), "parked cars stand on them")

def scene(name, out):
    """Lakes are cut at the edges of the squares, and piers and boats beyond them go: the cells have those."""
    S = json.loads((SRC / name / "scene.json").read_text()); U = shapely.union_all([box(*b) for b in region.HERO[name]]); O = U if name == "bergen" else U.union(box(-3760, 16040, -3300, 16500)); lakes = []
    for l in S["lakes"]:
        g = shapely.make_valid(shapely.Polygon(l["r"], l["h"])).intersection(U)
        lakes += [dict(z=l["z"], r=np.round(np.array(p.exterior.coords)[:-1], 2).tolist(), h=[np.round(np.array(h.coords)[:-1], 2).tolist() for h in p.interiors]) for p in cells.osm.polys(g) if p.area > 60]
    drive(S, name)
    n = len(S["lakes"]), len(S["piers"]); S["lakes"] = lakes; S["piers"] = [p for p in S["piers"] if O.contains(shapely.Point(*np.mean(p["r"], axis=0)))]; (out / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); print(name, "lakes and piers", n, "->", len(lakes), len(S["piers"]))

def trees(name):
    """Trees with their trunk on a carriageway go, and on Håøy those on the footpaths."""
    a, m = unpack(SRC / name / "trees.bin.gz"); t = join(a["t"], "<i2").reshape(6, -1); q = t[:2].T / 10 + m.get("origin", [0, 0]); G = cells.G["grade"]; on = G.beside(q) < .7
    if name == "flatoy":
        B = box(*json.loads((SRC / name / "scene.json").read_text())["hill"]["box"]); P = shapely.union_all([LineString(np.asarray(c)[:, :2]) for k, c in cells.G["ways"] if k.get("highway") in ("path", "footway", "track", "steps") and LineString(np.asarray(c)[:, :2]).intersects(B)]).buffer(1.7); shapely.prepare(P); k = shapely.contains_xy(P, *q.T) & shapely.contains_xy(B, *q.T); print(name, "trees on footpaths", int(k.sum())); on |= k
    m["n"] = int((~on).sum()); print(name, "trees on streets and paths left out", int(on.sum()), "of", len(on)); export.pack("trees", {**a, "t": export.split(t[:, ~on].copy())}, m)

def picture(name, out):
    """The satellite picture covers 8 km; keep the squares and 200 m around them, where it blends into the coarser one."""
    import cv2
    p = SRC / name / "mid.jpg"; S = json.loads((out / "scene.json").read_text()); x0, y0, x1, y1 = S["mid"]
    if not p.exists(): shutil.copy(out / "mid.jpg", p)
    a = cv2.imread(str(p)); m = (x1 - x0) / a.shape[1]; b = shapely.union_all([box(*q) for q in region.HERO[name]]).buffer(200).bounds; c0, r0, c1, r1 = int((b[0] - x0) / m), int((y1 - b[3]) / m), int(np.ceil((b[2] - x0) / m)), int(np.ceil((y1 - b[1]) / m))
    cv2.imwrite(str(out / "mid.jpg"), a[r0:r1, c0:c1], [cv2.IMWRITE_JPEG_QUALITY, 92]); S["pic"] = [round(v, 2) for v in (x0 + c0 * m, y1 - r1 * m, x0 + c1 * m, y1 - r0 * m)]; (out / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); print(name, "picture", a.shape, "->", (r1 - r0, c1 - c0), S["pic"])

def area(name):
    o = WEB / "data" if name == "bergen" else WEB / "data" / name; (SRC / name).mkdir(parents=True, exist_ok=True); export.OUT = o
    for n in ("terrain.bin.gz", "height.bin.gz", "buildings.bin.gz", "scene.json", "trees.bin.gz"):
        if not (SRC / name / n).exists(): shutil.copy(o / n, SRC / name / n)
    L = terrain(name, region.HERO[name]); buildings(name, region.HERO[name][0]); scene(name, o); picture(name, o); trees(name); return L

if __name__ == "__main__":
    F = pickle.load(open(WORK / "features.pkl", "rb"))
    for k, f in (("land", lambda v: v), ("lake", lambda v: v[0])): cells.G[k] = (shapely.STRtree([f(v) for v in F[k]]), F[k])
    cells.G["grade"] = grade.Roads(); cells.G["ways"] = F["road"]
    with futures.ProcessPoolExecutor(2, mp_context=multiprocessing.get_context("fork")) as p: L = sum(p.map(area, ("bergen", "flatoy")), [])
    pickle.dump(L, open(WORK / "hero_lines.pkl", "wb"))
