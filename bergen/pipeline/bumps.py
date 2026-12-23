"""Measures the road humps in the published ground: places where the road, as the page draws it, rises or sinks more than half a metre from the straight line between points 5 m before and 5 m after. Needs AREA=region.

  python3 bumps.py now              the site's files, into results/bumps.json under "now"
  python3 bumps.py before <folder>  the same for an older data folder

Left out: bridges, tunnels, and the parts of a road that run through or right in front of an underpass of data/low.json. Roads that pass under the E39 decks at Flatøy, which
stand on the ground's own mesh, still count, so a handful of the largest are the decks above."""
import json, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np, shapely
from scipy.spatial import Delaunay
import osm, region
from common import *
from ground import WID, is_lowered
from trim import join, unpack
C, M = 2000, 5
RES = ROOT / "results"
DATA = Path(sys.argv[2]) if len(sys.argv) > 2 else WEB / "data"

def ask(T, q):
    """Height of the points q on the triangles T, the highest where several lie over each other; NaN off them."""
    z = np.full(len(q), np.nan); lo, hi = T[:, :, :2].min(1), T[:, :, :2].max(1); i, k = shapely.STRtree(shapely.box(lo[:, 0], lo[:, 1], hi[:, 0], hi[:, 1])).query(shapely.points(q)); a, b, c = T[k, 0], T[k, 1], T[k, 2]; x, y = q[i].T
    d = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1]); d = np.where(np.abs(d) < 1e-9, 1e-9, d); u = ((b[:, 1] - c[:, 1]) * (x - c[:, 0]) + (c[:, 0] - b[:, 0]) * (y - c[:, 1])) / d; v = ((c[:, 1] - a[:, 1]) * (x - c[:, 0]) + (a[:, 0] - c[:, 0]) * (y - c[:, 1])) / d
    ok = np.minimum(np.minimum(u, v), 1 - u - v) > -1e-5; np.fmax.at(z, i[ok], (u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2])[ok]); return z
def square(name):
    a, m = unpack(DATA / ("" if name == "bergen" else name) / "terrain.bin.gz"); p = join(a["p"], "<i2").reshape(3, -1).T.astype(float); I = join(a["i"], "<i4"); T = []
    for l, ox, oy, oz, s, v0, vc, i0, ic, *_ in m["tiles"]: T.append((p[v0:v0 + vc] * s + [ox, oy, oz])[np.cumsum(I[i0:i0 + ic]).reshape(-1, 3)])
    return np.vstack(T)
def cell(i, j):
    """The triangles of a map square, made as js/cellwork.js makes them."""
    a, _ = unpack(DATA / "region" / f"{i}_{j}.bin.gz"); O = join(a["o"], "<i4").reshape(3, -1).T.astype(int); V = join(a["v"], "<i2").reshape(3, -1).T.astype(int); P = np.vstack([*[np.cumsum(q, 0) for q in np.split(O, np.cumsum(a["on"])[:-1])], np.cumsum(V, 0) * [8, 8, 2]])
    f = np.unique(P[:, :2], axis=0, return_index=True)[1]; f = f[Delaunay(P[f, :2]).simplices]; return P[f] / 32 + [i * C + C / 2, j * C + C / 2, 480]
def roads():
    S, big = [], []
    for e, t, c in osm.lines("way"):
        if t.get("highway") not in WID or t.get("area") == "yes" or t.get("indoor") == "yes" or is_lowered(t) or t.get("bridge") not in (None, "no"): continue
        l = shapely.LineString(c); s = np.arange(0, l.length, 1.)
        if len(s) > 2 * M: S.append(shapely.get_coordinates(shapely.line_interpolate_point(l, s))[:, :2]); big.append(t["highway"] != "service")
    return S, big
def one(a):
    k, q = a[1:]; T = square(a[0]) if isinstance(a[0], str) else cell(*a[0]); return k, ask(T, q)
def main():
    S, big = roads(); Q = np.vstack(S); at = np.r_[0, np.cumsum([len(s) for s in S])]; home = np.zeros(len(Q), int); B = []
    for n, bs in enumerate(region.HERO.values()):
        for b in bs: home[(Q >= b[:2]).all(1) & (Q <= b[2:]).all(1)] = n + 1; B.append(b)
    J = [(name, k, Q[k]) for n, name in enumerate(region.HERO) for k in [np.nonzero(home == n + 1)[0]]]; key = np.floor(Q / C).astype(int)
    for i, j in np.unique(key, axis=0):
        k = np.nonzero((home == 0) & (key == [i, j]).all(1))[0]
        if len(k) and (DATA / "region" / f"{i}_{j}.bin.gz").exists(): J.append(((int(i), int(j)), k, Q[k]))
    z = np.full(len(Q), np.nan)
    with Pool(4) as p:
        for k, h in p.imap_unordered(one, J): z[k] = h
    low = shapely.union_all([shapely.LineString([(q["o"][0] + s[0], q["o"][1] + s[1]), (q["o"][0] + s[3], q["o"][1] + s[4])]).buffer(s[6] + 4) for q in json.load(open(WEB / "data/low.json")) for s in q["s"] if abs(s[0] - s[3]) + abs(s[1] - s[4]) > .01]); shapely.prepare(low); z[shapely.contains_xy(low, *Q.T)] = np.nan; H = []
    for a, b, g in zip(at[:-1], at[1:], big):
        v = z[a:b]; d = np.nan_to_num(np.abs(v[M:-M] - (v[2 * M:] + v[:-2 * M]) / 2)); w = np.nonzero(d > .5)[0]
        while len(w): i = w[np.argmax(d[w])]; H.append((d[i], *Q[a + M + i], g)); w = w[np.abs(w - i) > 25]
    H = np.array(sorted(H, reverse=True)); edge = np.abs(H[:, 1:3] - np.round(H[:, 1:3] / C) * C).min(1)
    for b in B:
        inn = (H[:, 1:3] > np.array(b[:2]) - 8).all(1) & (H[:, 1:3] < np.array(b[2:]) + 8).all(1); edge = np.where(inn, np.minimum(edge, np.abs(np.hstack([H[:, 1:3], H[:, 1:3]]) - b).min(1)), edge)
    p = H[:, 3] > 0; n = lambda k: {"over_half_metre": int(k.sum()), "over_1_m": int((k & (H[:, 0] > 1)).sum()), "over_2_m": int((k & (H[:, 0] > 2)).sum())}
    f = RES / "bumps.json"; out = json.load(open(f)) if f.exists() else {}; out[sys.argv[1]] = dict(road_km=round(float(np.isfinite(z).sum()) / 1000), all=n(p | ~p), public=n(p), service=n(~p), within_8_m_of_a_border=n(edge < 8), largest_public=[[round(float(h[0]), 2), round(float(h[1])), round(float(h[2]))] for h in H[p][:20]]); json.dump(out, open(f, "w"), indent=1); print(json.dumps({k: v for k, v in out[sys.argv[1]].items() if k != "largest_public"})); print(out[sys.argv[1]]["largest_public"])
if __name__ == "__main__": main()
