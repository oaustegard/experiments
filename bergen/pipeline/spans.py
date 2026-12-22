"""The three big bridges at Flatøy as the laser survey saw them: deck line, cross-section, towers, cables, pontoons, lamp posts. Writes work/spans.json.

They are drawn by hand in the page, so the other scripts use clear() to keep their decks, cables and pontoons out of the trees, cars, boats and roofs.
Offsets run across the bridge from the mapped middle of the road, positive to the left when walking along p. Heights are metres above NN2000."""
import json, sys
import numpy as np, shapely
from scipy import ndimage as ni
from shapely.geometry import LineString, Point, Polygon
import grid, osm
from common import *

ALL = [
    dict(name="Nordhordlandsbrua", road=(1000512744, 197346061), walk=419087132, on=("trunk",), reach=230),
    dict(name="Gamle Hagelsundbrua", road=(4054558,), walk=1000512745, on=("trunk",)),
    dict(name="Krossnessundbrua", road=(4596706,), walk=747120765, on=("primary",))]
BRIDGES = ALL if AREA == "flatoy" else []
DRAWN = {i for b in ALL for i in (*b["road"], b["walk"])}      # these ways are left out everywhere else
NAMES = {b["name"] for b in BRIDGES}; WAYS = {i for b in BRIDGES for i in (*b["road"], b["walk"])}
load = lambda: json.loads((WORK / "spans.json").read_text()) if BRIDGES else []

def line(ids, W):
    c = W[ids[0]][1]
    for i in ids[1:]:
        q = W[i][1]; q = q if np.hypot(*(c[-1] - q[0])) < 1 else q[::-1]; assert np.hypot(*(c[-1] - q[0])) < 1; c = np.vstack([c, q[1:]])
    return c
def onward(p, W, kinds, skip, reach=60):
    """The road beyond the end of a bridge."""
    out, used = [np.array(p)], set(skip)
    while len(out) < 2 or LineString(out).length < reach:
        for i, (t, c) in W.items():
            if i in used or t.get("highway") not in kinds: continue
            q = c if np.hypot(*(c[0] - out[-1])) < .6 else c[::-1]
            if np.hypot(*(q[0] - out[-1])) < .6: out += list(q[1:]); used.add(i); break
        else: break
    l = LineString(out); return np.array([l.interpolate(s).coords[0] for s in np.arange(0, min(reach, l.length), 1.0)])
def surface():
    D, X = grid.load("dom025"), grid.load("domx025")
    return lambda x, y: np.where(np.asarray(y) < CORE[1] + .2, X.at(np.ravel(x), np.ravel(y), 0).reshape(np.shape(x)), D.at(np.ravel(x), np.ravel(y), 0).reshape(np.shape(x)))
class Frame:
    """Coordinates along and across a centreline given every metre."""
    def __init__(s, c):
        s.l = LineString(c); n = int(s.l.length) + 1; s.p = np.array([s.l.interpolate(i).coords[0] for i in range(n)]); d = np.gradient(ni.gaussian_filter1d(s.p, 3, axis=0, mode="nearest"), axis=0); s.t = d / np.linalg.norm(d, axis=1)[:, None]; s.n = np.column_stack([-s.t[:, 1], s.t[:, 0]])
    def xy(s, i, o): i = np.asarray(i); k = np.clip(np.round(i).astype(int), 0, len(s.p) - 1); return s.p[k] + s.t[k] * (i - k)[..., None] + s.n[k] * np.asarray(o)[..., None]
    def so(s, x, y):
        x, y = np.ravel(x), np.ravel(y); from scipy.spatial import cKDTree; k = cKDTree(s.p).query(np.column_stack([x, y]))[1]; d = np.column_stack([x, y]) - s.p[k]; return k + (d * s.t[k]).sum(1), (d * s.n[k]).sum(1)
OFF = np.arange(-16, 16.01, .25)

def deck_height(Z):
    """Road surface along the middle, whatever stands on it: Z is stations by offsets."""
    n = len(Z); mid = Z[:, np.abs(OFF) <= 2.5]; far = lambda i, r: mid[max(0, i - r):i + r + 1].ravel()
    a = ni.median_filter(np.array([np.median(far(i, 12)) for i in range(n)]), 61, mode="nearest"); out = np.full(n, np.nan)
    for _ in range(2):
        for i in range(n):
            v = far(i, 3); v = v[(v > a[i] - 1.2) & (v < a[i] + .9)]; out[i] = np.percentile(v, 40) if len(v) > 20 else np.nan
        k = np.isfinite(out); a = np.interp(np.arange(n), np.nonzero(k)[0], out[k]); a = ni.gaussian_filter1d(ni.median_filter(a, 15, mode="nearest"), 3, mode="nearest")
    return a
def blobs(k, gap=2):
    lab, n = ni.label(ni.binary_dilation(k, iterations=gap)); return [np.nonzero((lab == i + 1) & k) for i in range(n)]
def rnd(v, n=2): return [round(float(x), n) for x in v]

def main():
    W = {e["id"]: (t, c) for e, t, c in osm.lines("way")}; dom = surface(); H = grid.load("dtm1"); ground = lambda p: H.at(p[..., 0].ravel(), p[..., 1].ravel()).reshape(p.shape[:-1]); out = []; sup = [(e["id"], g) for e, t, g in osm.areas("area") if t.get("bridge:support") == "pier"]
    for B in BRIDGES:
        c = line(B["road"], W); a, b = onward(c[0], W, B["on"], B["road"], B.get("reach", 60)), onward(c[-1], W, B["on"], B["road"])
        F = Frame(np.vstack([a[:0:-1], c, b[1:]])); s0 = len(a) - 1; n = len(F.p); S, O = np.meshgrid(np.arange(n), OFF, indexing="ij"); Z = dom(*np.moveaxis(F.xy(S, O), -1, 0)); z = deck_height(Z)
        # the bridge starts and ends where the bare ground comes up to the road
        g = ground(F.xy(np.arange(n)[:, None] * np.ones(3), np.ones((n, 1)) * [-2, 0, 2])).mean(1); up = z - g > .15; m = n // 2; i0 = m - int(np.argmax(~up[m::-1])); i1 = m + int(np.argmax(~up[m:])); i0, i1 = max(0, i0 - 3), min(n - 1, i1 + 3)
        j0, j1 = i0, i1; i0, i1 = min(i0, s0 - 2), max(i1, n - len(b) + 2)      # never shorter than on the map, where the road is not painted
        print(f"\n{B['name']}: mapped {s0}..{n - len(b)}, off the ground {j0}..{j1} = {j1 - j0} m", flush=True)
        dz = Z - z[:, None]; dk = dict(name=B["name"], length=i1 - i0, abutments=[j0 - i0, j1 - i0])
        i = np.unique(np.append(np.arange(i0, i1, 5), i1)); dk["p"] = [rnd((*F.p[k], z[k])) for k in i]
        w = LineString(W[B["walk"]][1]); ws, wo = F.so(*np.array([w.interpolate(q).coords[0] for q in np.arange(0, w.length, 5)]).T); k = (ws > i0 + 20) & (ws < i1 - 20); off = float(np.median(wo[k])); dk["walk"] = dict(side="left" if off > 0 else "right", off=round(off, 2))
        q = np.abs(OFF - off) < .7; h = ni.gaussian_filter1d(ni.median_filter(np.median(Z[:, q] - z[:, None], axis=1), 41, mode="nearest"), 6, mode="nearest"); dk["walk"]["p"] = [rnd((*F.xy(np.array(k), np.array(off)), z[k] + h[k])) for k in i]
        # the road leading up to each end, starting at the bridge; ground height, as nothing outside CORE has roads painted on it
        dk["approach"] = [[rnd((*F.p[k], g[k])) for k in range(i0, -1, -5)], [rnd((*F.p[k], g[k])) for k in range(i1, n, 5)]]
        # median cross-section, away from towers
        def section(u, v):
            q = dz[u:v]; ok = np.abs(q) < 5; return [[float(o), round(float(np.median(q[ok[:, j], j])), 2), round(float(np.percentile(q[ok[:, j], j], 90)), 2), round(float(ok[:, j].mean()), 2)] for j, o in enumerate(OFF) if ok[:, j].mean() > .5]
        parts = dict(all=(i0 + 15, i1 - 15))
        if B["name"] == "Nordhordlandsbrua": parts = {"cable-stayed": (i0 + 15, s0 + 311), "floating": (s0 + 741, i1 - 60)}
        dk["sections"] = {}
        for nm, (u, v) in parts.items():
            q = section(u, v); top = [r for r in q if r[1] > -.4]; L = [r[0] for r in top]; dk["sections"][nm] = dict(s=[u - i0, v - i0], edges=[min(L), max(L)], girder=[q[0][0], q[-1][0]], profile=[r[:2] for r in q]); print(nm, "deck edges", min(L), max(L), "structure edges", q[0][0], q[-1][0])
        kids(dk, F, z, dz, dom, ground, sup, i0, i1); out.append(dk)
    (WORK / "spans.json").write_text(json.dumps(out, ensure_ascii=False)); return out

def kids(dk, F, z, dz, dom, ground, sup, i0, i1):
    """Towers, suspension cables, stays, pontoons and lamp posts of one bridge."""
    mid = np.abs(OFF - 1.5) < 2.6; st = np.array([i for i in range(i0, i1) if (dz[i][mid] > 8).sum() >= 4]); fine = np.arange(-9, 12.01, .25)
    along = lambda i: np.degrees(np.arctan2(F.t[int(i), 1], F.t[int(i), 0])); dk["pylons"], dk["piers"], dk["pontoons"], dk["lamps"], dk["cables"], dk["stays"] = [], [], [], [], {}, {}
    for q in (np.split(st, np.nonzero(np.diff(st) > 5)[0] + 1) if len(st) else []):     # a cross-beam high over the road marks a tower
        s = np.arange(np.median(q) - 6, np.median(q) + 6.01, .25); S, O = np.meshgrid(s, fine, indexing="ij"); A = dom(*np.moveaxis(F.xy(S, O), -1, 0)); d0 = z[int(np.median(q))]
        beam = (np.abs(O - 1.5) < 2.6) & (A > d0 + 8); bz = float(np.median(A[beam])); u, v = np.percentile(S[beam], [2, 98]); c = (u + v) / 2; legs = []
        for side in (-1, 1):
            k = (np.sign(O - 1.5) == side) & (np.abs(O - 1.5) > 3.2) & (A > bz + .8) & (np.abs(S - c) < (v - u) / 2 + .3); a, b = O[k].min() - .125, O[k].max() + .125; a, b = (np.percentile(O[k], 1), np.percentile(O[k], 99)); x, y = F.xy(np.array(c), np.array((a + b) / 2)); g = float(ground(np.array([[x, y]]))[0]); legs.append((*rnd((x, y)), *rnd((np.percentile(A[k], 90), g, v - u + .25, b - a + .25))))
        x, y = F.xy(np.array(c), np.array(0.)); dk["pylons"].append(dict(s=round(c - i0, 1), x=round(float(x), 2), y=round(float(y), 2), deck=round(float(d0), 2), beam=round(bz, 2), top=max(l[2] for l in legs), angle=round(float(along(c)), 1), legs=legs, off=[round(float(F.so(l[0], l[1])[1][0]), 2) for l in legs]))
    if dk["name"] == "Gamle Hagelsundbrua":
        for nm, lo, hi in (("right", -5.3, -3.3), ("left", 6.6, 8.1)):
            pts = []; tw = [t["s"] + i0 for t in dk["pylons"]]
            for i in range(int(tw[0]) - 75, int(tw[1]) + 76, 5):
                S, O = np.meshgrid(np.arange(i - 2, i + 2.1, .25), np.arange(lo, hi, .25), indexing="ij"); A = dom(*np.moveaxis(F.xy(S, O), -1, 0)); k = A > z[i] + 1.75
                if k.sum() < 4: continue
                m = A > np.percentile(A[k], 70) - .3; o = float(np.median(O[m & k])); pts.append(rnd((*F.xy(np.array(float(i)), np.array(o)), np.percentile(A[k], 85), i - i0, o)))
            dk["cables"][nm] = pts
    if dk["name"] == "Nordhordlandsbrua":
        t = dk["pylons"][0]["s"] + i0
        for nm, lo, hi in (("right", -6.2, -4.6), ("left", 7.8, 9.4)):      # returns from the stays, well clear of the railing and the tower
            S, O = np.meshgrid(np.arange(i0 + 40, i0 + 370, 1.), np.arange(lo, hi, .25), indexing="ij"); A = dom(*np.moveaxis(F.xy(S, O), -1, 0)) - np.interp(S, np.arange(len(z)), z); k = (A > 1.9) & (np.abs(S - t) > 5); dk["stays"][nm] = sorted({(int(a - i0), round(float(np.max(A[k & (S == a)])), 1)) for a in S[k]})
        for sid, g in sorted(sup, key=lambda q: F.so(*q[1].centroid.coords[0])[0][0]):
            s = float(F.so(*g.centroid.coords[0])[0][0]); S, O = np.meshgrid(np.arange(s - 30, s + 30, .25), np.arange(-40, 45, .25), indexing="ij"); A = dom(*np.moveaxis(F.xy(S, O), -1, 0)); side = (O < -7.5) | (O > 11)
            if not s - i0 > 420:        # the fixed foundation where the floating part begins: a round base in the sea
                x, y = g.centroid.coords[0]; e = np.array(g.exterior.coords) - [x, y]; r = shapely.contains_xy(g.buffer(-1), F.xy(S, O)[..., 0], F.xy(S, O)[..., 1]) & side; dk["piers"].append(rnd((x, y, np.median(A[r]), -30, 2 * np.hypot(*e.T).mean(), 2 * np.hypot(*e.T).mean()))); continue
            w = float(np.median(A[side & (np.abs(S - s) > 18)])); k = side & (A > w + 1.4) & (A < w + 5); lab, n = ni.label(k); k = np.isin(lab, np.nonzero(ni.sum(k, lab, range(1, n + 1)) > 400)[0] + 1)
            (a, b), (c, d) = np.percentile(S[k], [.5, 99.5]), np.percentile(O[k], [.5, 99.5]); x, y = F.xy(np.array((a + b) / 2), np.array((c + d) / 2)); i = int(round((a + b) / 2)); q = w + 1; top = float(np.median(A[k]))
            dk["pontoons"].append(dict(s=round((a + b) / 2 - i0, 1), x=round(float(x), 2), y=round(float(y), 2), length=round(d - c + .25, 1), breadth=round(b - a + .25, 1), top=round(top, 2), water=round(w, 2), freeboard=round(top - w, 2), deck=round(float(z[i]), 2), angle=round(float(along(i) + 90) % 180, 1), off=round((c + d) / 2, 1)))
    s = np.arange(i0, i1, .25); S, O = np.meshgrid(s, np.arange(-7, 9, .25), indexing="ij"); A = dom(*np.moveaxis(F.xy(S, O), -1, 0)) - np.interp(s, np.arange(len(z)), z)[:, None]; far = lambda a: all(abs(a - i0 - t["s"]) > 6 for t in dk["pylons"])
    side = 1 if dk["walk"]["off"] > 0 else -1; k = (A > 8.6) & (A < 10) & (O * side > 3.4) & (O < (6.5 if dk["cables"] else 9))
    for q in blobs(k, 3):
        a, o = float(s[q[0]].mean()), O[q]
        if 2 <= len(q[0]) < 30 and np.ptp(s[q[0]]) < 2.5 and far(a) and i0 + 4 < a < i1 - 4: dk["lamps"].append(rnd((*F.xy(np.array(a), np.array(np.median(o))), z[int(a)] + A[q].max(), a - i0), 1))

    q = dk["lamps"]; dk["lamps"] = [l for i, l in enumerate(q) if not (0 < i < len(q) - 1 and l[3] - q[i-1][3] < 24 and q[i+1][3] - l[3] < 24)]

def clear(pad=0.):
    """Everything the bridges cover, seen from above, widened by pad metres."""
    from shapely.ops import unary_union
    g = []
    for d in load():
        p = np.array(d["p"])[:, :2]; t = np.gradient(p, axis=0); t = np.column_stack([-t[:, 1], t[:, 0]]) / np.linalg.norm(t, axis=1)[:, None]; q = [v for x in d["sections"].values() for v in x["girder"]]
        g.append(Polygon(np.vstack([p + t * (max(q) + 1.5 + pad), (p + t * (min(q) - 1.5 - pad))[::-1]])).buffer(0))
        g += [LineString([(q["x"] + np.cos(np.radians(q["angle"])) * v, q["y"] + np.sin(np.radians(q["angle"])) * v) for v in (-q["length"] / 2 + q["breadth"] / 2, q["length"] / 2 - q["breadth"] / 2)]).buffer(q["breadth"] / 2 + 1.5 + pad) for q in d["pontoons"]]
        g += [Point(q[:2]).buffer(q[4] / 2 + 2 + pad) for q in d["piers"]] + [Point(q[:2]).buffer(5.5 + pad) for t in d["pylons"] for q in t["legs"]]
    return unary_union(g) if g else Polygon()

def report(R, path):
    o = ["Bridges at Flatoy, measured in Kartverket's 25 cm surface model (Prosjekt_DOM). Scene frame, heights in metres above NN2000.", "s = metres along the bridge from the first point of p. Offsets are across the bridge from the mapped road centre, + = left when walking along p."]
    for d in R:
        P = np.array(d["p"]); s = np.append(0, np.cumsum(np.hypot(*np.diff(P[:, :2], axis=0).T))); o += ["", f"== {d['name']}: p is {d['length']} m long; the deck is off the ground from s={d['abutments'][0]} to s={d['abutments'][1]}. It runs from ({P[0][0]:.1f}, {P[0][1]:.1f}) to ({P[-1][0]:.1f}, {P[-1][1]:.1f})", f"cycle and foot path: {d['walk']['side']} side, centre at offset {d['walk']['off']}", "deck height (s:z): " + " ".join(f"{a:.0f}:{z:.1f}" for a, z in zip(s[::8], P[::8, 2])) + f" {s[-1]:.0f}:{P[-1][2]:.1f}", f"highest {P[:, 2].max():.2f} at s={s[P[:, 2].argmax()]:.0f}, lowest {P[:, 2].min():.2f} at s={s[P[:, 2].argmin()]:.0f}"]
        for n, q in d["sections"].items(): o += [f"cross-section '{n}' (s {q['s'][0]}..{q['s'][1]}): deck from {q['edges'][0]} to {q['edges'][1]} = {q['edges'][1] - q['edges'][0]:.2f} m wide, structure to {q['girder'][0]} / {q['girder'][1]}", "  offset:height relative to p: " + " ".join(f"{a:g}:{b:+.2f}" for a, b in q["profile"])]
        for t in d["pylons"]: o += [f"tower at s={t['s']} ({t['x']}, {t['y']}): deck {t['deck']}, cross-beam top {t['beam']}, leg tops {t['top']}, leg centres at offsets {t['off']}, road angle {t['angle']} deg"] + ["  leg x {} y {} top {} ground {} size along {} across {}".format(*l) for l in t["legs"]]
        for q in d["piers"]: o.append("foundation at x {} y {}: top {}, bottom {} (guess), {} m across".format(*q[:5]))
        if d["pontoons"]:
            q = d["pontoons"]; o += [f"{len(q)} pontoons, spacing along the road " + " ".join(f"{b['s'] - a['s']:.1f}" for a, b in zip(q[:-1], q[1:])) + " m; rounded ends"] + ["  s {s} centre {x} {y}: {length} x {breadth} m, top {top}, water {water}, {freeboard} above the water, road deck {deck}, long axis at {angle} deg, centre offset {off}".format(**a) for a in q]
        for n, q in d["cables"].items(): o.append(f"main cable {n} (s:z@offset): " + " ".join(f"{a[3]:.0f}:{a[2]:.1f}@{a[4]:.1f}" for a in q))
        for n, q in d["stays"].items(): o.append(f"laser returns from stay cables, {n} side (s:metres above the deck): " + " ".join(f"{a}:{b}" for a, b in q))
        if d["lamps"]: q = [l[3] for l in d["lamps"]]; o.append(f"{len(q)} lamp heads found, about {np.median([l[2] - np.interp(l[3], s, P[:, 2]) for l in d['lamps']]):.1f} m above the deck, at s " + " ".join(f"{a:.0f}" for a in q))
    open(path, "w").write("\n".join(o) + "\n")
if __name__ == "__main__":
    R = main()
    if len(sys.argv) > 1: report(R, sys.argv[1])
