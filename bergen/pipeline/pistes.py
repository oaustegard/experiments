"""The ways down of the page: groomed ski runs on Ulriken and Fløyen, and the footpath from the top of Håøy to the sea. Needs AREA=region and cells.py features first.

  python3 pistes.py          data/region/runs.json and results/runs.json

A groomed run is the cheapest path over a 3 m grid of the survey: downhill and not too steep, off cliffs, clear of buildings and water, and better through open ground than
through trees. The page clears the trees within the width given at each point. The way down Håøy is the path on the map, on the ground as it is."""
import heapq, json, pickle, sys
import numpy as np, shapely
from scipy import ndimage as ni
from shapely.geometry import LineString, box
import cells
from cells import raw, burn
from common import *

R, RES = 3, ROOT / "results"
RUNS = {          # name, first point, last point, the lift that goes back up, the box to look in, and what the menu says
    "ulriken": ("Ulriken", (3196, -2168), (2236, -2475), "cab0", (1700, -3500, 4000, -1100), "From the top station of Ulriksbanen down to the lower one."),
    "floyen": ("Fløyen", (1192, -162), (553, 161), "fun0", (300, -900, 1700, 800), "From the viewpoint at Fløibanen's top station down to Skansen."),
}
TRAILS = {        # name, first point, last point, and what the menu says
    "haoy": ("Håøy", (-3598, 17104), (-3069, 16942), "The footpath from the top down to the sea, unprepared, with markers at the sharp turns."),
}

def grid(b):
    """Ground, steepness, tree height and distance to the nearest building on the 3 m grid, north up."""
    F = grid.F; z = raw("dtm", b); s = raw("dom", b); z = np.where(np.isfinite(z), z, 0); s = np.where(np.isfinite(s), s, z); q = box(*b)
    bld = burn([g for _, _, g in F["bld"] if g.intersects(q)], b); wet = burn([g for g, _ in F["lake"] if g.intersects(q)], b); road = burn([LineString(c).buffer(2) for t, c in F["road"] if LineString(c).intersects(q)], b)
    land = burn([g for g in F["land"] if g.intersects(q)], b); clear = ni.distance_transform_edt(~(bld | wet | ~land)); tree = np.where(bld, 0, np.clip(s - z, 0, 30)); smooth = ni.gaussian_filter(z, 1.6)
    k = lambda a, f: f(a[: a.shape[0] // R * R, : a.shape[1] // R * R].reshape(a.shape[0] // R, R, a.shape[1] // R, R).swapaxes(1, 2).reshape(a.shape[0] // R, a.shape[1] // R, -1), -1)
    Z = k(smooth, np.mean); g = np.hypot(*np.gradient(Z, R)); rough = np.sqrt(np.maximum(ni.uniform_filter((Z - ni.gaussian_filter(Z, 2)) ** 2, 5), 0))
    return Z, g, k(tree, np.median), k(clear, np.min), rough, k(road.astype(float), np.max)

def track(B):
    """The open track of the funicular, on the same grid. In its tunnels it is out of the way."""
    T = json.load(open(ROOT / "raw/hero/bergen/scene.json"))["funicular"]; L = [LineString([a[:2], b[:2]]).buffer(1.5) for t in T for a, b in zip(t, t[1:]) if min(a[3], b[3]) < .5]
    m = burn(L, B); h, w = m.shape; return m[: h // R * R, : w // R * R].reshape(h // R, R, w // R, R).any((1, 3))

def way(name, a, b, B):
    Z, G, tree, clear, rough, road = grid(B); clear = np.minimum(clear, ni.distance_transform_edt(~track(B)) * R - 3); H, W = Z.shape; ij = lambda p: (int((B[3] - p[1]) / R), int((p[0] - B[0]) / R)); s, e = ij(a), ij(b)
    cost = 1 + np.clip(G - .5, 0, 9) * 14 + 5 * np.clip(rough - .25, 0, 3) + np.where(tree > 2, .9, 0) + np.where(clear < 8, (8 - clear) * .35, 0); block = (clear < 2.2) | (G > 1)
    for p in (s, e): block[max(0, p[0] - 2): p[0] + 3, max(0, p[1] - 2): p[1] + 3] = False
    N = [(i, j, R * np.hypot(i, j)) for i in range(-2, 3) for j in range(-2, 3) if np.gcd(i, j) == 1]; D = np.full((H, W), np.inf); prev = {}; D[s] = 0; Q = [(0., s)]; GR = np.array(np.gradient(Z, R))
    while Q:
        d, p = heapq.heappop(Q)
        if p == e: break
        if d > D[p]: continue
        for i, j, L in N:
            q = (p[0] + i, p[1] + j)
            if not (0 <= q[0] < H and 0 <= q[1] < W) or block[q]: continue
            t = (Z[p] - Z[q]) / L; f = 1 if t > .12 else 1 + (.12 - t) * 16 if t > 0 else 2.9 + -t * 60
            if t > .38: f += (t - .38) * 7
            f += max(0, np.hypot(*GR[:, p[0], p[1]]) ** 2 - t * t - .03) * 6 # riding across a slope
            c = d + L * f * (cost[p] + cost[q]) / 2
            if c < D[q]: D[q] = c; prev[q] = p; heapq.heappush(Q, (c, q))
    else: raise SystemExit("no way down " + name)
    P = [e]
    while P[-1] != s: P.append(prev[P[-1]])
    P = np.array([(B[0] + (j + .5) * R, B[3] - (i + .5) * R) for i, j in P[::-1]], float)
    # evenly spaced and smooth, so that a turn is never tighter than skis can make
    def even(P, step): c = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.linspace(0, c[-1], int(c[-1] / step) + 1); return np.column_stack([np.interp(t, c, P[:, k]) for k in (0, 1)])
    P = even(P, 3); at = lambda A, P: ni.map_coordinates(A, [(B[3] - P[:, 1]) / R - .5, (P[:, 0] - B[0]) / R - .5], order=1, mode="nearest"); free = np.minimum(clear, 12)
    for _ in range(60):
        M = P.copy(); M[1:-1] = (P[:-2] + P[2:]) / 2; near = at(free, M) < 4; M[near] = P[near]; M[[0, -1]] = P[[0, -1]]; P = P * .5 + M * .5
    P = even(P, 6); w = ni.gaussian_filter1d(np.clip(at(free, P) - 2, 3, 7), 1); z = at(Z, P); return P, w, z, dict(tree=at(tree, P), steep=at(G, P), clear=at(clear, P), Z=Z, B=B)

def trail(a, b):
    """The shortest way along mapped paths from a to b, with a point every 2 m."""
    B = box(min(a[0], b[0]) - 300, min(a[1], b[1]) - 300, max(a[0], b[0]) + 300, max(a[1], b[1]) + 300); E = {}; node = lambda p: (round(p[0], 1), round(p[1], 1))
    for t, c in grid.F["road"]:
        c = np.asarray(c, float)[:, :2]
        if t.get("highway") not in ("path", "footway", "track", "steps") or not LineString(c).intersects(B): continue
        for p, q in zip(c, c[1:]): p, q = node(p), node(q); L = float(np.hypot(p[0] - q[0], p[1] - q[1])); E.setdefault(p, []).append((q, L)); E.setdefault(q, []).append((p, L))
    near = lambda p: min(E, key=lambda q: np.hypot(q[0] - p[0], q[1] - p[1])); s, e = near(a), near(b); D, prev, Q = {s: 0.}, {}, [(0., s)]
    while Q:
        d, p = heapq.heappop(Q)
        if p == e: break
        if d > D[p]: continue
        for q, L in E[p]:
            if d + L < D.get(q, 1e9): D[q] = d + L; prev[q] = p; heapq.heappush(Q, (d + L, q))
    P = [e]
    while P[-1] != s: P.append(prev[P[-1]])
    P = np.array(P[::-1]); c = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]; t = np.linspace(0, c[-1], int(c[-1] / 2) + 1); P = np.column_stack([np.interp(t, c, P[:, k]) for k in (0, 1)]); return np.column_stack([ni.gaussian_filter1d(P[:, k], 1.2, mode="nearest") for k in (0, 1)])

def main():
    grid.F = pickle.load(open(WORK / "features.pkl", "rb")); out, res = [], {}
    for k, (name, a, b, lift, B, about) in RUNS.items():
        P, w, z, q = way(name, a, b, B); L = float(np.hypot(*np.diff(P, axis=0).T).sum()); climb = float(np.clip(np.diff(z), 0, None).sum())
        res[k] = dict(length_m=round(L), drop_m=round(float(z[0] - z[-1])), climb_m=round(climb), steepest_percent=round(float(np.max(-np.diff(z) / 6) * 100)), through_trees_percent=round(float((q["tree"] > 2).mean() * 100)), narrowest_m=round(float(2 * w.min()), 1)); print(k, res[k], flush=True)
        out.append(dict(id="down-" + k, name=name, lift=lift, about=about, drop=res[k]["drop_m"], length=round(L, -1), p=[[round(float(x), 1), round(float(y), 1), round(float(v), 1)] for (x, y), v in zip(P, w)])); main.dbg[k] = (P, w, z, q)
    for k, (name, a, b, about) in TRAILS.items():
        P = trail(a, b); B = [int(v) for v in (P[:, 0].min() - 20, P[:, 1].min() - 20, P[:, 0].max() + 20, P[:, 1].max() + 20)]; z = ni.gaussian_filter(np.nan_to_num(raw("dtm", tuple(B))), 1); z = ni.map_coordinates(z, [B[3] - P[:, 1] - .5, P[:, 0] - B[0] - .5], order=1, mode="nearest"); L = float(np.hypot(*np.diff(P, axis=0).T).sum())
        res[k] = dict(length_m=round(L), drop_m=round(float(z[0] - z[-1])), climb_m=round(float(np.clip(np.diff(ni.gaussian_filter1d(z, 2)), 0, None).sum())), steepest_percent=round(float(np.max(z[:-5] - z[5:]) / 10 * 100))); print(k, res[k], [round(float(v)) for v in z[::25]], flush=True)
        out.append(dict(id="down-" + k, name=name, wild=True, about=about, drop=res[k]["drop_m"], length=round(L, -1), p=[[round(float(x), 1), round(float(y), 1)] for x, y in P]))
    (cells.OUT / "runs.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":"))); json.dump(res, open(RES / "runs.json", "w"), indent=1)
main.dbg = {}
if __name__ == "__main__": main()
