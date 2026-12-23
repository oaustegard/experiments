"""Levels the roads of the region: one smooth height profile for the whole road network, flat across each carriageway. Needs AREA=region and cells.py features.

  python3 grade.py          work/region/grade.pkl: points every metre along every carriageway, with height, half width and rank

cells.py cuts these levels into the ground and puts mesh vertices along both edges of every road, and keeps trees and lamps off them. extras.py and buses.py
drive the cars and the buses at the same heights, so that wheels and road meet."""
import pickle, sys, time
import numpy as np, shapely
from scipy import sparse
from scipy.spatial import cKDTree
from shapely.geometry import LineString
from common import *

STEP, TURNS = 4., 10        # metres between the points that are smoothed, and how often: a bell curve about 9 m wide
BUMPY = .25                 # metres: a drive that a smooth line passes closer than this stays as surveyed
APART = 2.                  # metres: a street that lies farther below or above a bigger road passes it without a junction
VERGE = .6                  # level ground beside the carriageway
ORDER = ("motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link", "secondary", "secondary_link", "tertiary", "busway", "unclassified", "residential", "living_street", "road", "service")
rank = lambda h: len(ORDER) - ORDER.index(h) if h in ORDER else 1

def runs(p, ok):
    """The parts of a piece that lie on surveyed land: a road that leaves the map is levelled up to its edge."""
    e = np.flatnonzero(np.diff(np.r_[0, ok.astype(int), 0])); return [p[a:b] for a, b in zip(e[::2], e[1::2]) if b - a > 1]

def build():
    import cells, grid
    t0 = time.time(); cells.ready(False); lane = Roads("lanes.pkl").t
    def ours(t, c):     # every public road, and the yards and service roads that a bus drives on
        if t["highway"] not in ORDER or t.get("area") == "yes": return False
        if t["highway"] != "service": return True
        l = LineString(c); return lane.query(shapely.get_coordinates(shapely.line_interpolate_point(l, np.linspace(0, l.length, max(3, int(l.length / 3))))))[0].__lt__(4).mean() > .6
    R = [(t, np.asarray(c, float)[:, :2]) for t, c in cells.G["road"][1] if ours(t, c)]
    # shared corners of the map's lines are the junctions; every line is cut there
    key = lambda c: np.round(c * 50).astype("i8"); use = {}
    for _, c in R:
        for k, q in enumerate(map(tuple, key(c))): use[q] = use.get(q, 0) + (2 if k in (0, len(c) - 1) else 1)
    N, X, piece, way, br, E = {}, [], [], [], [], []
    def node(p, w):
        k = tuple(key(p))
        if k not in N: N[k] = len(X); X.append(p)
        return N[k]
    for w, (t, c) in enumerate(R):
        cut = [k for k, q in enumerate(map(tuple, key(c))) if use[q] > 1]
        for a, b in zip(cut[:-1], cut[1:]):
            l = LineString(c[a:b + 1]); n = max(1, int(np.ceil(l.length / STEP)))
            if l.length < .05: continue
            ids = [node(c[a], w)]
            for q in shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(1, n) * l.length / n)): ids.append(len(X)); X.append(q)
            ids.append(node(c[b], w)); piece.append(np.array(ids)); way.append(w); E += list(zip(ids[:-1], ids[1:]))
    X = np.array(X); n = len(X); way = np.array(way); print(len(R), "roads", len(piece), "pieces", n, "points", f"{time.time() - t0:.0f}s", flush=True)
    wid, rk, deck = np.zeros(n), np.zeros(n, int), np.zeros(n, bool); isb = np.array([bool(t.get("bridge") not in (None, "no")) for t, _ in R])
    nx = np.zeros((n, 2))
    for p, w in zip(piece, way):
        t = R[w][0]; q = rank(t["highway"]); d = np.gradient(X[p], axis=0); d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; nx[p] = np.column_stack([-d[:, 1], d[:, 0]]); up = q > rk[p]; wid[p] = np.where(up | ((q == rk[p]) & (cells.width(t) > wid[p])), cells.width(t), wid[p]); rk[p] = np.maximum(rk[p], q)
        if isb[w]: deck[p[1:-1]] = True
    # the survey across the middle of the road; on a bridge the deck
    z0 = np.full(n, np.nan); cell = np.floor(X / cells.C).astype(int); o = np.array([-.3, -.15, 0, .15, .3])
    for i, j in np.unique(cell, axis=0):
        if not (RAW / f"dtm_{i}_{j}.npy").exists(): continue
        k = np.nonzero((cell == [i, j]).all(1))[0]; W = (i * cells.C - 8, j * cells.C - 8, i * cells.C + cells.C + 8, j * cells.C + cells.C + 8); D = grid.Grid(cells.fill(cells.raw("dtm", W)), W, 1); z0[k] = np.median([D.at(*(X[k] + nx[k] * (wid[k] * f)[:, None]).T) for f in o], axis=0)
    pin = np.zeros(n, bool); decks = {}
    for p, w in zip(piece, way):
        if isb[w]: decks.setdefault(w, []).append(p)
    for w, P in decks.items():
        c = R[w][1]; q = cells.span(c, cells.width(R[w][0])); s = LineString(q[:, :2])
        for p in P: z0[p] = np.interp(shapely.line_locate_point(s, shapely.points(X[p])), np.r_[0, np.cumsum(np.hypot(*np.diff(q[:, :2], axis=0).T))], q[:, 2]); pin[p] = True
    ok = np.isfinite(z0); z0[~ok] = 0; E = np.array(E); f = ok[E].all(1); E = E[f]; A = sparse.coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); A.data[:] = 1; deg = np.asarray(A.sum(1)).ravel()
    def smooth(z, hold):
        z = z.copy(); h = z[hold]
        for _ in range(TURNS): z = np.where(deg > 0, (z + A @ z / np.maximum(deg, 1)) / 2, z); z[hold] = h
        return z
    z0 = np.maximum(z0, .75); z = smooth(z0, pin); print("smoothed", f"{time.time() - t0:.0f}s", flush=True)
    # where a small road runs onto a bigger one it takes the level of that one; the biggest go first
    hold = pin.copy()
    for q in sorted(set(rk), reverse=True)[1:]:
        big = np.nonzero((rk > q) & ~deck & ok)[0]; me = np.nonzero((rk == q) & ~hold & ok)[0]
        if not len(big) or not len(me): continue
        d, i = cKDTree(X[big]).query(X[me], k=1); e = big[i]; k = (d < wid[e] / 2 + 1) & (np.abs(z0[me] - z[e]) < APART); hold[me[k]] = True; z0[me[k]] = z[e[k]]; keep = rk > q; v = z0.copy(); v[keep] = z[keep]; z = np.where(keep, z, smooth(v, hold | keep))
    # points every metre
    P, K = [], []
    cut = [(r, w) for p, w in zip(piece, way) for r in runs(p, ok[p])]
    for k, (p, w) in enumerate(cut):
        c = X[p]; s = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]; u = np.linspace(0, s[-1], max(2, int(s[-1]) + 1)); t = R[w][0]; P.append(np.column_stack([np.interp(u, s, c[:, 0]), np.interp(u, s, c[:, 1]), np.interp(u, s, z[p]), np.full(len(u), cells.width(t) / 2), np.full(len(u), rank(t["highway"])), np.full(len(u), isb[w]), np.full(len(u), k)])); K.append(len(u))
    P = np.vstack(P); pickle.dump(dict(p=P.astype("f8"), n=np.array(K)), open(WORK / "grade.pkl", "wb")); g = P[:, 5] < .5; yards(P, K)
    print(f"{len(P) / 1e3:.0f} km, moved from the survey by {np.percentile(np.abs(z - z0)[ok & ~hold], [50, 95, 99.5]).round(2)} m (half, 95%, 99.5%)", f"{time.time() - t0:.0f}s")

def yards(P, K):
    """Drives and other service roads whose survey is bumpy get a level of their own, which meets that of the public roads they start from. Nothing above moves for them."""
    import cells, grid
    T = cKDTree(P[P[:, 5] < .5, :2]); B = P[P[:, 5] < .5]; Q, N, at = [], [], []; have = 0; k0 = len(K)
    R = [(t, np.asarray(c, float)[:, :2]) for t, c in cells.G["road"][1] if t["highway"] == "service" and t.get("area") != "yes" and t.get("bridge") in (None, "no")]
    # the network of these roads: joined where they share a corner, with a point every 2 m
    key = lambda c: list(map(tuple, np.round(c * 50).astype("i8"))); use = {}
    for _, c in R:
        for k, q in enumerate(key(c)): use[q] = use.get(q, 0) + (2 if k in (0, len(c) - 1) else 1)
    X, node, L, W, E = [], {}, [], [], []
    for t, c in R:
        q = key(c); cut = [k for k in range(len(c)) if use[q[k]] > 1]
        for a, b in zip(cut[:-1], cut[1:]):
            l = LineString(c[a:b + 1])
            if l.length < 4: continue
            n = max(2, round(l.length / 2)); ids = []
            for k, x in enumerate(shapely.get_coordinates(shapely.line_interpolate_point(l, np.linspace(0, l.length, n + 1)))):
                e = q[a] if k == 0 else q[b] if k == n else None
                if e is None or e not in node: X.append(x); e is not None and node.setdefault(e, len(X) - 1); ids.append(len(X) - 1)
                else: ids.append(node[e])
            L.append(np.array(ids)); W.append(cells.width(t) / 2); E += list(zip(ids[:-1], ids[1:]))
    X = np.array(X); E = np.array(E); n = len(X); z = np.full(n, np.nan); cell = np.floor(X / cells.C).astype(int)
    for i, j in np.unique(cell, axis=0):
        if not (RAW / f"dtm_{i}_{j}.npy").exists(): continue
        k = np.nonzero((cell == [i, j]).all(1))[0]; w = (i * cells.C - 8, j * cells.C - 8, i * cells.C + cells.C + 8, j * cells.C + cells.C + 8); z[k] = grid.Grid(cells.fill(cells.raw("dtm", w)), w, 1).at(*X[k].T)
    ok = np.isfinite(z); z = np.maximum(np.where(ok, z, 0), .75); d, i = T.query(X, distance_upper_bound=8); near = np.isfinite(d); i = np.minimum(i, len(B) - 1); hold = near & (d < B[i, 3] + VERGE); z[hold] = B[i[hold], 2]; raw = z.copy(); E = E[ok[E].all(1)]     # nothing beyond the survey pulls on a road
    A = sparse.coo_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (n, n)).tocsr(); A.data[:] = 1; deg = np.maximum(np.asarray(A.sum(1)).ravel(), 1)
    for _ in range(14): z = np.where(hold, raw, (z + A @ z / deg) / 2)
    m = 0
    for ids, w in ((r, w) for p, w in zip(L, W) for r in runs(p, ok[p])):
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(X[ids], axis=0).T))]
        if hold[ids].all() or np.abs(raw[ids] - z[ids]).max() < BUMPY: continue
        u = np.linspace(0, s[-1], max(2, int(s[-1]) + 1)); q = np.column_stack([np.interp(u, s, X[ids, 0]), np.interp(u, s, X[ids, 1]), np.interp(u, s, z[ids]), np.full(len(u), w), np.full(len(u), 1.), np.zeros(len(u)), np.full(len(u), k0 + m)]); Q.append(q); N.append(len(u)); m += 1
    Q = np.vstack(Q); pickle.dump(dict(p=np.vstack([P, Q]).astype("f8"), n=np.r_[K, N]), open(WORK / "grade.pkl", "wb")); print(f"drives: {len(Q) / 1e3:.0f} km of {sum(len(i) for i in L) * 2 / 1e3:.0f} levelled", flush=True)

class Roads:
    """The levelled network, asked by place."""
    def __init__(self, name="grade.pkl"):
        d = pickle.load(open(WORK / name, "rb")); self.p = d["p"]; self.at = np.cumsum(np.r_[0, d["n"]]); self.look()
    def look(self):
        self.g = np.nonzero(self.p[:, 5] < .5)[0]; self.b = np.nonzero(self.p[:, 5] > .5)[0]; self.t = cKDTree(self.p[self.g, :2]); self.tb = cKDTree(self.p[self.b, :2])
    def beside(self, q, decks=False, reach=14.):
        """Metres from the nearest edge of a carriageway, negative on it."""
        out = np.full(len(q), reach)
        for t, i in ((self.t, self.g), (self.tb, self.b))[: 2 if decks else 1]:
            d, k = t.query(q, k=10, distance_upper_bound=reach); w = np.r_[self.p[i, 3], 0.]; out = np.minimum(out, np.where(np.isfinite(d), d - w[k], reach).min(1))
        return out
    def level(self, q, more=VERGE):
        """Height of the road at each place, of the biggest where several meet; NaN beside the roads."""
        d, k = self.t.query(q, k=10, distance_upper_bound=12.); P = np.vstack([self.p[self.g], np.zeros((1, 7))]); on = np.isfinite(d) & (d < P[k, 3] + more); s = np.where(on, P[k, 4] * 100 - d, -1e9); b = s.argmax(1); r = np.arange(len(q)); return np.where(on.any(1), P[k[r, b], 2], np.nan)
    def deck(self, q, reach=2.):
        """Height of the bridge deck whose middle line passes within `reach` of each place, else NaN."""
        d, k = self.tb.query(q, distance_upper_bound=reach); return np.where(np.isfinite(d), self.p[self.b[np.minimum(k, len(self.b) - 1)], 2], np.nan)
    def pieces(self, w):
        """Pieces on the ground that come near the window w."""
        x, y = self.p[:, 0], self.p[:, 1]; k = np.unique(np.searchsorted(self.at, np.nonzero((x > w[0]) & (x < w[2]) & (y > w[1]) & (y < w[3]))[0], side="right") - 1); return [self.p[self.at[i]:self.at[i + 1]] for i in k if self.p[self.at[i], 5] < .5]
if __name__ == "__main__": build()
