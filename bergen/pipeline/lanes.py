"""Closed tracks for the moving boats: cheapest path round the harbour through hand-picked waypoints, where cost rises near land, piers and berthed ships. Writes lanes + beffen into scene.json."""
import json, pickle, numpy as np, cv2, shapely
from scipy.ndimage import distance_transform_edt
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
from shapely.geometry import Polygon
from common import *

X0, Y0, X1, Y1, C = -1600, -200, 400, 1500, 3.0
FIXED = [(-46, 292.4, 98, 13, np.pi), (-455, 655, 240, 32, 2.806), (-233.5, 846, 238, 34, .2962)]     # the ships placed by hand in movers.js
WAY = dict(
    motor=([(120, 75), (-100, 230), (-300, 520), (-640, 660), (-560, 560), (-250, 330), (20, 130)], 7),
    sailing=([(-190, 330), (-420, 590), (-900, 960), (-1100, 940), (-800, 700), (-390, 520), (-215, 290)], 11),
    express=([(-240, 420), (-420, 600), (-900, 880), (-1420, 1120), (-1000, 800), (-450, 540), (-250, 340)], 12),
    yacht=([(-20, 190), (-225, 400), (-560, 700), (-860, 860), (-640, 660), (-250, 350), (-20, 130)], 8))

def rect(x, y, L, W, a):
    c, s = np.cos(a), np.sin(a); return Polygon([(x + u * c - v * s, y + u * s + v * c) for u, v in [(L/2, W/2), (-L/2, W/2), (-L/2, -W/2), (L/2, -W/2)]])
def smooth(p, n):
    for _ in range(n): p = (np.roll(p, 1, 0) + 2 * p + np.roll(p, -1, 0)) / 4
    return p
def main():
    S = json.load(open(OUT / "scene.json")); w, h = int((X1 - X0) / C), int((Y1 - Y0) / C); img = np.zeros((h, w), "u1")
    ij = lambda p: np.round(np.column_stack([(np.asarray(p, float)[:, 0] - X0) / C, (Y1 - np.asarray(p, float)[:, 1]) / C])).astype("i4")
    land = pickle.load(open(WORK / "land.pkl", "rb")).intersection(shapely.box(X0, Y0, X1, Y1))
    for g in getattr(land, "geoms", [land]):
        m = np.zeros_like(img); cv2.fillPoly(m, [ij(g.exterior.coords)], 1); [cv2.fillPoly(m, [ij(r.coords)], 0) for r in g.interiors]; img |= m
    for p in S["piers"]: cv2.fillPoly(img, [ij(p["r"])], 1)
    for x, y, L, W, a, *_ in S["boats"]: cv2.fillPoly(img, [ij(rect(x, y, L, W, a).exterior.coords)], 1)
    for f in FIXED: cv2.fillPoly(img, [ij(rect(*f).exterior.coords)], 1)
    D = distance_transform_edt(img == 0) * C; at = lambda p: D[tuple(np.clip(ij(p)[:, ::-1], 0, [h - 1, w - 1]).T)]
    N = np.arange(h * w).reshape(h, w); G = {}
    def graph(clear):
        if clear in G: return G[clear]
        cost = np.where(D < clear, 60 + 400 * (D < 1), 1 + 3 * np.exp(-(D - clear) / 18)); I, J, V = [], [], []
        for dr, dc in [(0, 1), (1, 0), (1, 1), (1, -1)]:
            q = (slice(0, h - dr), slice(max(0, -dc), w - max(0, dc))); r = (slice(dr, h), slice(max(0, dc), w - max(0, -dc))); I.append(N[q].ravel()); J.append(N[r].ravel()); V.append(((cost[q] + cost[r]) / 2 * np.hypot(dr, dc)).ravel())
        G[clear] = coo_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), shape=(h * w, h * w)).tocsr(); return G[clear]
    def route(a, b, clear):
        (c0, r0), (c1, r1) = ij([a, b]); _, pre = dijkstra(graph(clear), directed=False, indices=N[r0, c0], return_predecessors=True); k = N[r1, c1]; o = []
        while k >= 0: o.append(k); k = pre[k]
        o = np.array(o[::-1]); return np.column_stack([X0 + (o % w) * C, Y1 - (o // w) * C])
    def snap(q, clear):
        c, r = ij([q])[0]; R, K = np.nonzero(D >= clear + 3); k = np.argmin((R - r) ** 2 + (K - c) ** 2); return X0 + K[k] * C, Y1 - R[k] * C
    S["lanes"] = {}
    for name, (W, clear) in WAY.items():
        W = [snap(q, clear) for q in W]; p = np.vstack([route(W[i], W[(i + 1) % len(W)], clear)[:-1] for i in range(len(W))])[::4]; 
        for _ in range(45):
            q = smooth(p, 2)
            if at(q).min() < max(clear * .7, 5): break
            p = q
        p = p[::2]
        s = np.linspace(0, 1, 9)[:, None, None]; e = (p + (np.roll(p, -1, 0) - p) * s).reshape(-1, 2); S["lanes"][name] = p.round(1).tolist(); print(name, "points", len(p), "length %.0f m" % np.hypot(*(np.roll(p, -1, 0) - p).T).sum(), "least clearance %.1f m" % at(e).min(), "at", e[at(e).argmin()].round())
    b = np.array(S["beffen"]); print("beffen before: least clearance %.1f" % at(b[4:-4]).min(), b[0], b[-1]); p = route(b[0], b[-1], 8)[::3]; q = p.copy()
    for _ in range(40): q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
    q = np.vstack([b[0], q[1:-1:2], b[-1]]); S["beffen"] = q.round(1).tolist(); d = at(q); print("beffen after", len(q), "clearance along the way", d.round(0)[::4].tolist())
    (OUT / "scene.json").write_text(json.dumps(S, separators=(",", ":"), ensure_ascii=False))
if __name__ == "__main__": main()
