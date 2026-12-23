"""The bus routes from Flatøy, from Entur's journey planner: a table for results/buses.md, and the rides of the page.

  python3 buses.py fetch     departures of a weekday, a Saturday and a Sunday into raw/entur/
  python3 buses.py lanes     the lane each ride drives in: work/region/lanes.pkl, for grade.py and cells.py
  python3 buses.py trips     the rides with their heights: data/region/trips.bin.gz
  python3 buses.py level     sets the published rides on the road levels again after a new run of grade.py, without the timetable
  python3 buses.py table     results/buses.json and results/buses.md"""
import collections, json, sys, urllib.request
from pathlib import Path
HERE = Path(__file__).resolve().parent.parent; RAW = HERE / "raw/entur"; RES = HERE / "results"
URL = "https://api.entur.io/journey-planner/v3/graphql"; DAYS = {"weekday": "2027-01-05", "saturday": "2027-01-09", "sunday": "2027-01-10"}
def ask(q, **v):
    r = urllib.request.Request(URL, json.dumps(dict(query=q, variables=v)).encode(), {"Content-Type": "application/json", "ET-Client-Name": "austegard-personal"})
    d = json.load(urllib.request.urlopen(r, timeout=60))
    if d.get("errors"): raise SystemExit(json.dumps(d["errors"])[:800])
    return d["data"]
CALLS = """query($id: String!, $t: DateTime!) { stopPlace(id: $id) { id name estimatedCalls(startTime: $t, timeRange: 86400, numberOfDepartures: 600, arrivalDeparture: departures) {
  aimedDepartureTime quay { id publicCode } destinationDisplay { frontText } serviceJourney { id line { id publicCode name } journeyPattern { id } quays { id name stopPlace { id name } } } } } }"""
NEAR = "query { stopPlacesByBbox(minimumLatitude: 60.523, minimumLongitude: 5.235, maximumLatitude: 60.553, maximumLongitude: 5.285) { id name latitude longitude transportMode } }"
def fetch():
    RAW.mkdir(parents=True, exist_ok=True); S = ask(NEAR)["stopPlacesByBbox"]; json.dump(S, open(RAW / "stops.json", "w"), ensure_ascii=False); print(*[(s["id"], s["name"], s["latitude"], s["longitude"], s["transportMode"]) for s in S], sep="\n")
    for s in S:
        for d, t in DAYS.items():
            q = ask(CALLS, id=s["id"], t=t + "T04:00:00+01:00")["stopPlace"]; json.dump(q, open(RAW / f"{s['id'].split(':')[-1]}_{d}.json", "w"), ensure_ascii=False); print(s["name"], d, len(q["estimatedCalls"]))
TRIPS = {                           # the page's rides: line, first and last stop of the ride, last stop of the bus
    "bus-flatoy": ("300E", "Bergen busstasjon", "Flatøy terminal", "Knarvik terminal"), "bus-austmarka": ("300", "Flatøy terminal", "Austmarka", "Austmarka"),
    "bus-skjelanger": ("310", "Flatøy terminal", "Skjelanger kai", "Skjelanger kai"), "bus-adland": ("313", "Flatøy terminal", "Ådland snuplass", "Ådland snuplass")}
WAY = """query($id: String!) { serviceJourney(id: $id) { id line { publicCode name } pointsOnLink { length points } estimatedCalls(date: "2027-01-05") { aimedArrivalTime aimedDepartureTime quay { id name latitude longitude stopPlace { id name } } } } }"""
def ways():
    q = json.load(open(RAW / "63509_weekday.json"))["estimatedCalls"]
    for k, (line, a, b, end) in TRIPS.items():
        for c in q:
            j = c["serviceJourney"]; n = [u["stopPlace"]["name"] for u in j["quays"]]
            if j["line"]["publicCode"] == line and n[-1] == end and a in n and b in n[n.index(a):]: break
        else: raise SystemExit("no trip for " + k)
        d = ask(WAY, id=j["id"])["serviceJourney"]; json.dump(d, open(RAW / f"{k}.json", "w"), ensure_ascii=False); print(k, j["id"], len(d["estimatedCalls"]), "stops", d["pointsOnLink"] and d["pointsOnLink"]["length"], "points", d["estimatedCalls"][0]["aimedDepartureTime"][11:16], d["estimatedCalls"][-1]["aimedArrivalTime"][11:16])
# Where the timetable's line is wrong: from here, to there (None: the end), by way of these. It cuts across the grass at Flatøy terminal, where the only way in and out
# is by the roundabout, and it leaves Fløyfjelltunnelen by a side tunnel.
MEND = {"bus-flatoy": [((3, 2462), (-302, 2587), [(-45, 2433), (-89, 2454), (-180, 2499), (-224, 2521), (-278, 2562), (-285, 2570)]), ((-2697, 15453), None, [(-2698, 15447), (-2694, 15436), (-2683, 15431), (-2680, 15424), (-2647, 15390), (-2628, 15363), (-2626, 15354), (-2631, 15346), (-2638, 15346), (-2649, 15355), (-2657, 15363)])]}
MEND["bus-skjelanger"] = MEND["bus-adland"] = [((-2680, 15391), (-2715, 15391), [(-2683, 15395), (-2700, 15413), (-2685, 15431), (-2674, 15434), (-2667, 15446), (-2669, 15453), (-2676, 15461), (-2690, 15461), (-2698, 15447), (-2701, 15433), (-2709, 15406)])]
def match(p, S, TAG, WAYS):
    """The timetable's line runs up to ten metres beside the road and straight across roundabouts. Follow the roads of the map instead: of all drives along
    them, in the direction of travel, the one that keeps closest to the line. Returns its corners, the road each stretch belongs to, and how far along it each
    point of p lies."""
    import heapq, numpy as np; from scipy.spatial import cKDTree
    T = cKDTree(S[:, :2]); tube = np.array([TAG[int(v)].get("tunnel") == "yes" for v in S[:, 3]]); g = np.gradient(p, axis=0); an = np.arctan2(g[:, 1], g[:, 0]); obs = np.unique(np.r_[np.arange(0, len(p), 3), len(p) - 1])
    N, X, out = {}, [], []; E = {}
    def node(c):
        k = tuple(np.round(c * 50).astype(int))
        if k not in N: N[k] = len(X); X.append(c); out.append([])
        return N[k]
    for w in {int(v) for i in T.query_ball_point(p[::4], 90) for v in S[i, 3]}:
        t = TAG[w]; c = np.asarray(WAYS[w], float)[:, :2]; q = [node(v) for v in c]; L = np.hypot(*np.diff(c, axis=0).T); one = (t.get("oneway") in ("yes", "-1") or t.get("junction") == "roundabout" or t["highway"] == "motorway") and "no" not in (t.get("oneway:bus"), t.get("oneway:psv")); fw, bw = t.get("oneway") != "-1", not one or t.get("oneway") == "-1"; E[w] = c, q, L, fw, bw
        for a, b, l in zip(q[:-1], q[1:], L):
            if fw: out[a].append((b, l, w))
            if bw: out[b].append((a, l, w))
    def cands(q):
        x = p[q]; C = []
        for w in {int(S[i, 3]) for i in T.query_ball_point(x, 60) if tube[i] or np.hypot(*(S[i, :2] - x)) < 26}:
            c, _, L, *_ = E[w]; d = np.diff(c, axis=0); f = np.clip(((x - c[:-1]) * d).sum(1) / np.maximum(L ** 2, 1e-9), 0, 1); e = np.hypot(*(c[:-1] + d * f[:, None] - x).T); k = int(e.argmin()); t = TAG[w]
            C.append((w, k, float(f[k]), c[k] + d[k] * f[k], (e[k] / (16 if t.get("tunnel") == "yes" else 7)) ** 2 + 3 * (1 - abs(np.cos(np.arctan2(d[k, 1], d[k, 0]) - an[q]))) + (.4 if t["highway"] == "service" else 0)))
        C.append((-1, 0, 0., x, 14.)); return C
    def reach(a, far):
        """Shortest drives from a place on a road to all corners within `far` metres."""
        w, k, f, x, _ = a; D, B, H = {}, {}, []
        if w < 0: return D, B
        c, q, L, fw, bw = E[w]
        if fw: H.append(((1 - f) * L[k], q[k + 1], -1, w))
        if bw: H.append((f * L[k], q[k], -1, w))
        heapq.heapify(H)
        while H:
            d, v, u, w = heapq.heappop(H)
            if v in D or d > far: continue
            D[v] = d; B[v] = u, w
            for b, l, w in out[v]:
                if b not in D: heapq.heappush(H, (d + l, b, v, w))
        return D, B
    def drive(a, b, D):
        """Length of the drive from a to b and the corner it comes through; None when there is none."""
        if a[0] < 0 or b[0] < 0: return None
        c, q, L, fw, bw = E[b[0]]; k, f = b[1:3]; R = []
        if a[0] == b[0] and a[1] == k and (fw and f >= a[2] or bw and f <= a[2]): R.append((abs(f - a[2]) * L[k], -1))
        if fw and q[k] in D: R.append((D[q[k]] + f * L[k], q[k]))
        if bw and q[k + 1] in D: R.append((D[q[k + 1]] + (1 - f) * L[k], q[k + 1]))
        return min(R, key=lambda r: r[0]) if R else None
    prev = cands(obs[0]); cost = np.array([c[4] for c in prev]); K = [prev]; back = []; skip = []; o = obs[0]; used = [o]
    for q in obs[1:]:
        C = cands(q)
        if len(C) < 2 and q != obs[-1]: skip.append(q); continue      # deep in a tunnel, which the timetable draws as a few straight lines
        gc = np.hypot(*np.diff(p[o:q + 1], axis=0).T).sum(); M = np.full((len(C), len(prev)), 1e9); V = {}
        for j, a in enumerate(prev):
            D = reach(a, 3 * gc + 200)
            for i, b in enumerate(C):
                r = drive(a, b, D[0]); jump = np.hypot(*(b[3] - a[3])); M[i, j] = cost[j] + (abs(r[0] - gc) / 6 if r else 30 + abs(jump - gc) / 6 if a[0] >= 0 and b[0] >= 0 else 3 + abs(jump - gc) / 6); V[i, j] = r, D[1]
        k = M.argmin(1); cost = M[np.arange(len(C)), k] + np.array([c[4] for c in C]); back.append([(int(j), *V[i, int(j)]) for i, j in enumerate(k)]); prev = C; K.append(C); o = q; used.append(q)
    i = int(cost.argmin()); R, W = [K[-1][i][3]], []; at = [0]     # read backwards
    for n in range(len(back) - 1, -1, -1):
        j, r, B = back[n][i]; a, b = K[n][j], K[n + 1][i]
        if r:
            v, w = r[1], b[0]
            while v >= 0: R.append(X[v]); W.append(w); v, w = B[v]
            W.append(w)
        else: W.append(-1)
        R.append(a[3]); at.append(len(R) - 1); i = j
    R = np.array(R[::-1]); W = np.array(W[::-1]); at = len(R) - 1 - np.array(at[::-1]); L = np.r_[0, np.cumsum(np.hypot(*np.diff(R, axis=0).T))]
    for q in np.nonzero(W < 0)[0]: print(f"   leaves the roads from {R[q].round()} to {R[q + 1].round()}")
    return R, W, np.interp(np.arange(len(p)), used, L[at])
def trips(lanes=False):
    """Put the four rides on the roads as drawn: heights from the ground, the drawn bridge decks, or a slope through each tunnel. Needs AREA=region."""
    import pickle, numpy as np, shapely, shapely.ops
    from shapely.geometry import LineString, Point; from scipy import ndimage as ni; from scipy.spatial import cKDTree
    import cells, export, rail; from osm import proj
    S, TAG, WAYS = [], [], []
    for _, t, c in rail.osm("way"):
        h = t.get("highway", "")
        if h.split("_")[0] not in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "busway", "living") or len(c) < 2 or t.get("name") == "Munkebotntunnelen": continue      # a side tunnel off Fløyfjelltunnelen that no ride takes
        WAYS.append(c); p = rail.even(c, 6); d = np.gradient(p, axis=0); S.append(np.column_stack([p, np.arctan2(d[:, 1], d[:, 0]), np.full(len(p), len(TAG))])); TAG.append(t)
    S = np.vstack(S); num = lambda v, d: float(v) if str(v).isdigit() else d
    decks = []; page = cells.OUT.parent; LANE = []; road = None if lanes else cells.Roads()
    for f in (page / "scene.json", page / "flatoy/scene.json"): decks += [(LineString(b["p"]), b["w"]) for b in json.load(open(f))["bridges"]]
    for r in json.load(open(page / "flatoy/scene.json"))["roads"]: decks.append((LineString(r["p"]), 9))
    for f in [] if lanes else cells.files(): decks += [(LineString(b["p"]), b["w"]) for b in pickle.load(open(f, "rb"))["bridges"]]
    from shapely import STRtree
    T2 = STRtree([l for l, _ in decks]); out = {}; full = []; blob = []; n = []; meta = []
    for k, (line, a, b, end) in TRIPS.items():
        d = json.load(open(RAW / f"{k}.json")); s, i, la, lo = d["pointsOnLink"]["points"], 0, 0, 0; P = []
        while i < len(s):
            r = []
            for _ in (0, 1):
                v = sh = 0
                while True:
                    q = ord(s[i]) - 63; i += 1; v |= (q & 31) << sh; sh += 5
                    if q < 32: break
                r.append(~(v >> 1) if v & 1 else v >> 1)
            la += r[0]; lo += r[1]; P.append((lo / 1e5, la / 1e5))
        P = np.column_stack(proj(*np.array(P).T))
        for c0, c1, by in MEND.get(k, []): near = lambda c: int(np.hypot(*(P[:60 if k != "bus-flatoy" else None] - c).T).argmin()); P = np.vstack([P[:near(c0) + 1], by, P[near(c1):] if c1 else np.zeros((0, 2))])
        l = LineString(P)
        calls = [(c["quay"]["stopPlace"]["name"], *[float(v) for v in proj(c["quay"]["longitude"], c["quay"]["latitude"])]) for c in d["estimatedCalls"]]
        # stops in order along the line, each after the one before
        at, s0 = [], 0.; L = l.length; grid_ = np.arange(0, L, 4); G = shapely.get_coordinates(shapely.line_interpolate_point(l, grid_)); left = len(calls)
        for nm, x, y in calls:
            left -= 1; e = np.hypot(G[:, 0] - x, G[:, 1] - y) + np.where(grid_ < s0, 1e6, 0); m = e.min(); j = int(np.argmax(e < m + 12)); j += int(np.argmin(e[j:j + 12])); at.append(float(grid_[j])); s0 = at[-1] + 8
        i0 = next(i for i, c in enumerate(calls) if c[0] == a); i1 = max(i for i, c in enumerate(calls) if c[0] == b); u0, u1 = at[i0], at[i1]; m = int((u1 - u0) / 5); ss = np.linspace(u0, u1, m + 1); p = shapely.get_coordinates(shapely.line_interpolate_point(l, ss)); p[:, 0] = ni.gaussian_filter1d(p[:, 0], 1.1, mode="nearest"); p[:, 1] = ni.gaussian_filter1d(p[:, 1], 1.1, mode="nearest"); step = (u1 - u0) / m
        # Leave out turns on the spot: a few metres into a dead end and back, or round the terminal before setting off. A detour with a stop stays.
        where = [round((v - u0) / step) for v in at]; keep = np.ones(m + 1, bool); turn = lambda i: np.dot(p[i] - p[i - 3], p[i + 3] - p[i]) / (np.hypot(*(p[i] - p[i - 3])) * np.hypot(*(p[i + 3] - p[i])) + 1e-9)
        for i in range(3, m - 3):
            if turn(i) > -.7 or turn(i) > min(turn(max(3, i - 1)), turn(min(m - 4, i + 1))): continue
            w = 3
            while i - w > 0 and i + w < m and np.hypot(*(p[i - w] - p[i + w])) < 14: w += 1
            lo_, hi = (0, i + 1) if i < 25 else (i - w + 1, i + w - 1)
            if w > 25 or any(lo_ < q < hi for q in where): continue
            keep[lo_:hi] = False; print(f"   turn on the spot left out at {p[i].round()}, {(hi - lo_) * 5} m")
        # The bus terminal in Bergen lies under the roof of a building that is drawn solid: the ride begins where the bus comes out.
        g0, top_ = rail.survey(p[:80]); roof = top_ - g0 > 4; out_ = next(i for i in range(70) if not roof[i:i + 8].any()); out_ += 5 * (out_ > 0); keep[:out_] = False; print(f"   starts {out_ * 5} m from the stop") if out_ else None
        left = np.cumsum(keep) - 1; p = p[keep]; m = len(p) - 1; R, W, along = match(p, S, TAG, WAYS); m = max(1, round(along[-1] / 5)); step = along[-1] / m; u = np.linspace(0, along[-1], m + 1); L_ = np.r_[0, np.cumsum(np.hypot(*np.diff(R, axis=0).T))]; q = np.column_stack([np.interp(u, L_, v) for v in R.T]); tag = W[np.clip(np.searchsorted(L_, u, side="right") - 1, 0, len(W) - 1)]; d0 = np.array([np.hypot(*(p - v).T).min() for v in q]); print(f"   {along[-1]:.0f} m, {d0.mean():.1f} m from the timetable's line, at most {d0.max():.1f} m"); left = np.round(along / step).astype(int)[np.clip(left, 0, len(along) - 1)]; p = np.column_stack([ni.gaussian_filter1d(v, .8, mode="nearest") for v in q.T])
        flag = lambda f: np.array([v >= 0 and bool(f(TAG[v])) for v in tag]); run = lambda m, k: ni.binary_opening(ni.binary_closing(np.pad(m, 9), iterations=k), iterations=k)[9:-9]
        tun = flag(lambda t: t.get("tunnel") == "yes")
        tun = ni.binary_closing(np.pad(tun, 9), iterations=6)[9:-9]; g = np.gradient(p, axis=0); an = np.arctan2(g[:, 1], g[:, 0]); br = ni.binary_closing(np.pad(flag(lambda t: t.get("bridge") not in (None, "no")), 9), iterations=2)[9:-9] & ~tun; one = ni.uniform_filter1d(flag(lambda t: t.get("oneway") == "yes" or t.get("junction") == "roundabout" or t.get("highway") == "motorway").astype(float), 9)
        # drive on the right, in the middle of the lane: a wide one-way road has two of them
        wide = np.array([cells.width(TAG[v]) if v >= 0 else 5. for v in tag]); off = ni.gaussian_filter1d(np.where(one > .5, np.where(wide > 6, np.minimum(wide / 4, 1.75), 0), np.clip(wide / 4, 1.3, 1.8)), 2.5); axis = p; p = p + np.column_stack([np.sin(an), -np.cos(an)]) * off[:, None]; p = np.column_stack([ni.gaussian_filter1d(v, 1., mode="nearest") for v in p.T])
        if lanes:
            for r in np.split(np.arange(m + 1), np.nonzero(np.diff(tun.astype(int)))[0] + 1):
                if tun[r[0]] or len(r) < 3: continue
                l = LineString(p[r]); u = shapely.get_coordinates(shapely.line_interpolate_point(l, np.arange(0, l.length, 1.))); LANE.append(np.column_stack([u, np.zeros(len(u)), np.full(len(u), 1.4), np.zeros((len(u), 2)), np.full(len(u), len(LANE))]))
            continue
        top = np.array([num(TAG[v].get("maxspeed"), 50 if v >= 0 else 40) if v >= 0 else 40 for v in tag]); zt, _ = rail.survey(p); z = zt.copy(); miss = 0
        for q in np.nonzero(br)[0]:
            c = [(decks[i][0].distance(Point(p[q])) - decks[i][1] / 2, i) for i in T2.query(Point(p[q]).buffer(12))]; c = [v for v in c if v[0] < 3.5]
            if c: z[q] = max(shapely.get_coordinates(decks[i][0].interpolate(decks[i][0].project(Point(p[q]))), include_z=True)[0, 2] for _, i in c)
            else: miss += 1; z[q] = np.nan
        # the mouth is where the ground rises over the road
        lab, c = ni.label(tun); tubes = []
        for i in range(1, c + 1):
            r = np.nonzero(lab == i)[0]; e, f = r[0], r[-1]
            for w in range(max(1, e - 6), min(e + 8, m)):
                if zt[w] > np.nanmedian(zt[max(0, w - 6):w]) + 3: e = w; break
            for w in range(min(m - 1, f + 6), max(f - 8, 1), -1):
                if zt[w] > np.nanmedian(zt[w + 1:w + 7]) + 3: f = w; break
            if f - e < 1 or np.nanmax(zt[e:f + 1]) < min(np.nanmedian(zt[max(0, e - 7):e]), np.nanmedian(zt[f + 1:f + 8])) + 2.5: continue
            for _ in range(12):      # and it lasts until the ground is level with the road
                if e > 8 and zt[e - 1] > zt[e - 2] + .45: e -= 1
                if f < m - 8 and zt[f + 1] > zt[f + 2] + .45: f += 1
            e -= 1; f += 1; h0, h1 = np.nanmedian(z[max(0, e - 4):e + 1]), np.nanmedian(z[f:f + 5]); z[e:f + 1] = np.linspace(h0, h1, f - e + 1); room = np.where((np.arange(e, f + 1) > e + 8) & (np.arange(e, f + 1) < f - 8), zt[e:f + 1] - 9 - z[e:f + 1], 0); dip = ni.gaussian_filter1d(ni.minimum_filter1d(np.minimum(room, 0), 41), 14); w = np.minimum(np.arange(f - e + 1), np.arange(f - e + 1)[::-1]); z[e:f + 1] += dip * np.minimum(1, w / 12); tubes.append((int(e), int(f)))
        ok = np.isfinite(z); z = np.interp(np.arange(m + 1), np.nonzero(ok)[0], z[ok]); inside = np.zeros(m + 1, bool); [inside.__setitem__(slice(e, f + 1), True) for e, f in tubes]; soft = ni.gaussian_filter1d(ni.median_filter(z, 5), 1.6); z = np.where(br, ni.gaussian_filter1d(z, 1.2), soft); w = ni.gaussian_filter1d(ni.maximum_filter1d((np.abs(np.gradient(z)) / step > .14).astype(float), 13), 3); z = z * (1 - w) + ni.gaussian_filter1d(z, 5) * w      # no bus climbs a step in the survey
        lev = road.level(axis); lev = np.where(np.isfinite(lev), lev, road.level(p)); on = np.isfinite(lev) & ~br & ~inside; lev = np.interp(np.arange(m + 1), np.nonzero(on)[0], lev[on]); w = np.clip(ni.gaussian_filter1d(on.astype(float), 1.) * 2 - 1, 0, 1); z = z * (1 - w) + lev * w      # the levelled roads of grade.py
        slope = np.abs(np.gradient(z)) / step; print(f"{k}: {u1 - u0:.0f} m, {i1 - i0 + 1} stops, tunnels {[round((f - e) * step) for e, f in tubes]}, bridges {br.mean() * 100:.1f}% (no deck {miss}), off road {(tag < 0).sum()}, steepest {slope.max() * 100:.0f}% at {p[slope.argmax()].round()}, off the ground {np.abs(np.where(br | inside, 0, z - zt)).max():.1f} m")
        q = np.column_stack([p * 8, z * 20]).round().astype("i4"); full.append(q); blob.append(np.diff(q, axis=0, prepend=np.zeros((1, 3), "i4"))); n.append(len(q)); meta.append(dict(id=k, line=line, stops=[[calls[i][0], int(max(0, left[where[i]]))] for i in range(i0, i1 + 1)], tubes=tubes)); out[k] = (top / 10).round().astype("u1")
    if lanes: return pickle.dump(dict(p=np.vstack(LANE), n=np.array([len(v) for v in LANE])), open(cells.WORK / "lanes.pkl", "wb"))
    json.dump({m["id"]: dict(line=m["line"], km=round(float(np.hypot(*np.diff(q[:, :2] / 8, axis=0).T).sum()) / 1000, 1), stops=len(m["stops"]), tunnels=len(m["tubes"])) for m, q in zip(meta, full)}, open(RES / "trips.json", "w"), indent=1)
    B = np.vstack(blob); export.pack("trips", dict(p=export.split(np.vstack([B[:, 0], B[:, 1], B[:, 2]]).ravel().astype("i4")), v=np.concatenate([out[m["id"]] for m in meta]), n=np.array(n, "i4")), dict(trips=meta))
def level():
    import numpy as np, cells, export, region; from scipy import ndimage as ni; from mend import unpack, join
    d, m = unpack(cells.OUT / "trips.bin.gz"); q = join(d["p"], "<i4").reshape(3, -1).T.astype("i4"); at = np.r_[0, np.cumsum(d["n"])]; road = cells.Roads(); out = []
    for a, b, t in zip(at[:-1], at[1:], m["trips"]):
        p = np.cumsum(q[a:b], 0); z = p[:, 2] / 20; x = p[:, :2] / 8; lev = road.level(x); on = np.isfinite(lev) & (np.abs(lev - z) < 3) & ~np.isfinite(road.deck(x, 4.))
        for e, f in t["tubes"]: on[int(e):int(f) + 1] = False
        dz = np.where(on, np.nan_to_num(lev) - z, 0)
        for bx in region.HERO["flatoy"]: k = (x > bx[:2]).all(1) & (x < bx[2:]).all(1) & (np.abs(dz) > .3); on[k] = False; dz[k] = 0     # the decks of the E39 stand on their own there
        i = np.nonzero(on)[0]; gap = ~on & (ni.binary_closing(on, iterations=2)); dz[gap] = np.interp(np.nonzero(gap)[0], i, dz[i]); lev = np.where(gap, z + dz, lev); on |= gap; w = ni.uniform_filter1d(on.astype(float), 5); dz = ni.uniform_filter1d(dz, 5) / np.maximum(w, .2); dz = np.where(on & (w > .99), np.nan_to_num(lev) - z, dz); new = p.copy(); new[:, 2] = np.round((z + dz) * 20); print(t["id"], f"{on.mean() * 100:.0f}% on levelled road, moved by", np.percentile(np.abs(dz), [50, 95, 99.9]).round(2), "steepest", (np.abs(np.diff(new[:, 2] / 20)) / np.maximum(np.hypot(*np.diff(x, axis=0).T), .5)).max().round(2), "was", (np.abs(np.diff(z)) / np.maximum(np.hypot(*np.diff(x, axis=0).T), .5)).max().round(2)); out.append(np.diff(new, axis=0, prepend=np.zeros((1, 3), "i4")))
    B = np.vstack(out); export.OUT = cells.OUT; export.pack("trips", dict(d, p=export.split(np.vstack([B[:, 0], B[:, 1], B[:, 2]]).ravel().astype("i4"))), m)
def table():
    """Every departure from the two stops on Flatøy, by line, last stop and sequence of stops after Flatøy."""
    HOME = {"63509": "Flatøy terminal", "33711": "Blandeverket"}; G = collections.OrderedDict(); raw = 0
    for sid, name in HOME.items():
        for day in DAYS:
            seen = set()
            for c in json.load(open(RAW / f"{sid}_{day}.json"))["estimatedCalls"]:
                j = c["serviceJourney"]; q = j["quays"]; raw += 1
                if j["id"] in seen: continue
                seen.add(j["id"]); at = [i for i, u in enumerate(q) if u["id"] == c["quay"]["id"]]
                if not at: at = [i for i, u in enumerate(q) if u["stopPlace"]["id"].endswith(":" + sid)]
                rest = [u["stopPlace"]["name"] for u in q[at[0] + 1:]]
                if not rest: continue
                k = (name, j["line"]["publicCode"], rest[-1], tuple(rest)); g = G.setdefault(k, dict(weekday=[], saturday=[], sunday=[], signs=collections.Counter(), ids=set())); g[day].append(c["aimedDepartureTime"][11:16]); g["signs"][c["destinationDisplay"]["frontText"]] += 1; g["ids"].add(j["id"])
    # A trip counts as school-only when the sign says so or when its last stop is a school and it runs on weekdays alone.
    school = lambda end, g: any("skule" in s.lower() or "skole" in s.lower() for s in g["signs"]) or (("skule" in end.lower() or "vgs" in end.lower()) and not g["saturday"] and not g["sunday"])
    V = [dict(stop=a, line=l, destination=e, after=list(r), **{d: sorted(g[d]) for d in DAYS}, signs=sorted(g["signs"]), school=school(e, g), ids=g["ids"]) for (a, l, e, r), g in G.items()]
    json.dump(dict(days=DAYS, source="Entur journey planner v3", variants=[{k: v for k, v in q.items() if k != "ids"} for q in V]), open(RES / "buses.json", "w"), ensure_ascii=False, indent=1)
    for q in V:
        if q["stop"] == "Flatøy terminal": print(q["line"], "→", q["destination"], "SCHOOL" if q["school"] else "", [len(q[d]) for d in DAYS], q["signs"], len(q["after"]), "·".join(q["after"])[:230])
    F = sorted((q for q in V if q["stop"] == "Flatøy terminal"), key=lambda q: (q["line"], q["destination"], -sum(len(q[d]) for d in DAYS)))
    M = ["# Bus routes from Flatøy", "", f"All departures from Flatøy terminal on a weekday ({DAYS['weekday']}), a Saturday ({DAYS['saturday']}) and a Sunday ({DAYS['sunday']}), from Entur's journey planner. Each row is one line, one last stop and one sequence of stops. A trip that calls at Flatøy terminal twice counts once, at its first call. Flatøy's other stop, Blandeverket, has no trips of its own: every bus that calls there also calls at Flatøy terminal.", "",
         "| Line | Destination | Places served after Flatøy terminal | Weekday | Saturday | Sunday | Note |", "|---|---|---|---:|---:|---:|---|"]
    for q in F: M.append(f"| {q['line']} | {q['destination']} | {', '.join(q['after'][:-1]) or 'none, it runs direct'} | {len(q['weekday']) or '–'} | {len(q['saturday']) or '–'} | {len(q['sunday']) or '–'} | {'school-only' if q['school'] else 'by way of Frekhaug, then back through Flatøy' if q['line'] == '300' and 'Frekhaug terminal' in q['after'] else ''} |")
    M += ["", "“School-only” marks trips that end at a school on weekdays alone, or carry the sign “Skulerute” (school route). Trips on line 300 that end at Alversund skule also run at weekends, so they are ordinary trips.", "", "Made by `pipeline/buses.py`; the departure times are in `buses.json`. Data: Entur, under the Norwegian Licence for Open Government Data (NLOD)."]
    (RES / "buses.md").write_text("\n".join(M) + "\n")
    only = [q for q in V if q["stop"] == "Blandeverket"]; far = set().union(*[q["ids"] for q in V if q["stop"] == "Flatøy terminal"])
    print("Blandeverket without Flatøy terminal:", [(q["line"], q["destination"], [len(q[d]) for d in DAYS], len(q["ids"] - far)) for q in only if q["ids"] - far]); print(len(V), "variants")
if __name__ == "__main__" and sys.argv[1] in ("fetch", "ways", "trips", "level", "table"): globals()[sys.argv[1]]()
if __name__ == "__main__" and sys.argv[1] == "lanes": trips(True)
