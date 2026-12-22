"""Cut the two detailed squares out of the files built by the other scripts: ground, walls and roofs outside them now come from cells.py.
Needs AREA=region and work/region/features.pkl. Reads raw/hero/NAME/, copies of the files as export.py wrote them (made on the first run: delete them after a new export.py), and overwrites terrain.bin.gz,
buildings.bin.gz and scene.json of both areas. Writes work/region/hero_lines.pkl (the ground along the edges of the squares) and ring_colours.npy (house
colours around the centre of Bergen that were read off a photograph)."""
import gzip, json, pickle, shutil
import numpy as np, shapely
from shapely.geometry import LineString, box
import cells, export, grid, region
from common import *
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

def terrain(name, rects):
    a, m = unpack(SRC / name / "terrain.bin.gz"); P = join(a["p"], "<i2").reshape(3, -1).T; I = join(a["i"], "<i4"); V, N, F, L = [], [], [], []; n = 0
    U = shapely.union_all([box(*b) for b in rects]); x0, y0, x1, y1 = U.buffer(60).bounds
    for l, ox, oy, oz, s, v0, vc, i0, ic, *_ in m["tiles"]:
        if l > 1: continue
        v = P[v0:v0 + vc] * s + [ox, oy, oz]; f = np.cumsum(I[i0:i0 + ic]).reshape(-1, 3); c = v[f].mean(1); k = (c[:, 0] > x0) & (c[:, 0] < x1) & (c[:, 1] > y0) & (c[:, 1] < y1); V.append(v); N.append(a["n"][:, v0:v0 + vc].T / 127.); F.append(f[k] + n); L.append(np.full(k.sum(), l)); n += vc
    V, N, F, L = np.vstack(V), np.vstack(N), np.vstack(F), np.concatenate(L)
    # vertices repeated along the borders of the packed tiles are one again
    _, first, inv = np.unique(np.round(V / .03).astype(int), axis=0, return_index=True, return_inverse=True); F = first[inv.ravel()][F]; bad = (F[:, 0] == F[:, 1]) | (F[:, 1] == F[:, 2]) | (F[:, 0] == F[:, 2]); F, L = F[~bad], L[~bad]
    V, N, F, L = clip(V, N, F, L, sorted({(0, v) for b in rects for v in (b[0], b[2])} | {(1, v) for b in rects for v in (b[1], b[3])})); c = V[F].mean(1); k = shapely.contains_xy(U, c[:, 0], c[:, 1]); F, L = F[k], L[k]
    p, q = V[F[:, 1], :2] - V[F[:, 0], :2], V[F[:, 2], :2] - V[F[:, 0], :2]; e = np.abs(p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]); F, L = F[e > 1e-3], L[e > 1e-3]
    lines = []; used = np.unique(F); ring = np.array(U.exterior.coords)
    for p, q in zip(ring[:-1], ring[1:]):
        ax = 0 if abs(p[0] - q[0]) < 1e-6 else 1; c = p[ax]; lo, hi = sorted((p[1 - ax], q[1 - ax])); k = used[(np.abs(V[used, ax] - c) < 5e-3) & (V[used, 1 - ax] > lo - .01) & (V[used, 1 - ax] < hi + .01)]
        if not len(k): continue
        # treetops were part of the ground outside the square: the edge goes back to bare ground
        w = (int(c) - 3, int(lo) - 2, int(c) + 3, int(hi) + 2) if ax == 0 else (int(lo) - 2, int(c) - 3, int(hi) + 2, int(c) + 3); h, _ = cells.height(w); z = np.maximum(grid.Grid(h, w, 1).at(V[k, 0], V[k, 1]), .7); print(name, "edge", ax, c, len(k), "moved by %.1f m at most, %.2f on average" % (np.abs(z - V[k, 2]).max(), np.abs(z - V[k, 2]).mean())); V[k, 2] = z
        o = np.argsort(V[k, 1 - ax]); s, z = V[k, 1 - ax][o], z[o]; u = np.r_[True, np.diff(s) > .02]; lines.append((ax, float(c), s[u], z[u]))
    coast = a["coast"].astype("f8"); mid = (coast[:, :3] + coast[:, 3:]) / 2; coast = coast[shapely.contains_xy(U, mid[:, 0], mid[:, 1])]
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

def scene(name, out):
    """Lakes are cut at the edges of the squares, and piers and boats beyond them go: the cells have those."""
    S = json.loads((SRC / name / "scene.json").read_text()); U = shapely.union_all([box(*b) for b in region.HERO[name]]); O = U if name == "bergen" else U.union(box(-3760, 16040, -3300, 16500)); lakes = []
    for l in S["lakes"]:
        g = shapely.make_valid(shapely.Polygon(l["r"], l["h"])).intersection(U)
        lakes += [dict(z=l["z"], r=np.round(np.array(p.exterior.coords)[:-1], 2).tolist(), h=[np.round(np.array(h.coords)[:-1], 2).tolist() for h in p.interiors]) for p in cells.osm.polys(g) if p.area > 60]
    n = len(S["lakes"]), len(S["piers"]); S["lakes"] = lakes; S["piers"] = [p for p in S["piers"] if O.contains(shapely.Point(*np.mean(p["r"], axis=0)))]; (out / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False)); print(name, "lakes and piers", n, "->", len(lakes), len(S["piers"]))

if __name__ == "__main__":
    D = WEB / "data"; L = []; F = pickle.load(open(WORK / "features.pkl", "rb"))
    for k, f in (("land", lambda v: v), ("lake", lambda v: v[0])): cells.G[k] = (shapely.STRtree([f(v) for v in F[k]]), F[k])
    for name, o in (("bergen", D), ("flatoy", D / "flatoy")):
        (SRC / name).mkdir(parents=True, exist_ok=True)
        for n in ("terrain.bin.gz", "buildings.bin.gz", "scene.json"):
            if not (SRC / name / n).exists(): shutil.copy(o / n, SRC / name / n)
        export.OUT = o; L += terrain(name, region.HERO[name]); buildings(name, region.HERO[name][0]); scene(name, o)
    pickle.dump(L, open(WORK / "hero_lines.pkl", "wb"))
