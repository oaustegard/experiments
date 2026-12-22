"""The bus routes from Flatøy, from Entur's journey planner: a table for results/buses.md, and the rides of the page.

  python3 buses.py fetch     departures of a weekday, a Saturday and a Sunday into raw/entur/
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
def trips():
    """Put the four rides on the roads as drawn: heights from the ground, the drawn bridge decks, or a slope through each tunnel. Needs AREA=region."""
    import pickle, numpy as np, shapely, shapely.ops
    from shapely.geometry import LineString, Point; from scipy import ndimage as ni; from scipy.spatial import cKDTree
    import cells, export, rail; from osm import proj
    S, TAG, WAYS = [], [], []
    for _, t, c in rail.osm("way"):
        h = t.get("highway", "")
        if h.split("_")[0] not in ("motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "busway", "living") or len(c) < 2: continue
        WAYS.append(c); p = rail.even(c, 6); d = np.gradient(p, axis=0); S.append(np.column_stack([p, np.arctan2(d[:, 1], d[:, 0]), np.full(len(p), len(TAG))])); TAG.append(t)
    S = np.vstack(S); tree = cKDTree(S[:, :2]); num = lambda v, d: float(v) if str(v).isdigit() else d
    decks = []; page = cells.OUT.parent
    for f in (page / "scene.json", page / "flatoy/scene.json"): decks += [(LineString(b["p"]), b["w"]) for b in json.load(open(f))["bridges"]]
    for r in json.load(open(page / "flatoy/scene.json"))["roads"]: decks.append((LineString(r["p"]), 9))
    for f in cells.files(): decks += [(LineString(b["p"]), b["w"]) for b in pickle.load(open(f, "rb"))["bridges"]]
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
        P = np.column_stack(proj(*np.array(P).T)); l = LineString(P)
        # Entur draws a long tunnel as a few straight lines; the map has its curves
        for v, tg in enumerate(TAG):
            if tg.get("tunnel") != "yes" or tg.get("oneway") != "yes" or len(WAYS[v]) < 2: continue
            w = LineString(WAYS[v]); e, f = Point(w.coords[0]), Point(w.coords[-1])
            if w.length < 100 or l.distance(e) > 60 or l.distance(f) > 60: continue
            s, u = l.project(e), l.project(f)
            if u > s and .85 < w.length / (u - s) < 1.15: l = LineString([*shapely.ops.substring(l, 0, s - 20).coords, *w.coords, *shapely.ops.substring(l, u + 20, l.length).coords]); print("  ", tg.get("name"), round(w.length), "m")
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
        left = np.cumsum(keep) - 1; p = p[keep]; m = len(p) - 1
        g = np.gradient(p, axis=0); an = np.arctan2(g[:, 1], g[:, 0]); D, I = tree.query(p, k=12, distance_upper_bound=25); tag = np.full(m + 1, -1)
        for q in range(m + 1):
            best = 1e9
            for e, w in zip(D[q], I[q]):
                if w < len(S) and (c := e + 14 * abs(np.sin(S[w, 2] - an[q]))) < best: best, tag[q] = c, int(S[w, 3])
        flag = lambda f: np.array([v >= 0 and bool(f(TAG[v])) for v in tag]); run = lambda m, k: ni.binary_opening(ni.binary_closing(np.pad(m, 9), iterations=k), iterations=k)[9:-9]
        tun = flag(lambda t: t.get("tunnel") == "yes")
        tun = ni.binary_closing(np.pad(tun, 9), iterations=6)[9:-9]; g = np.gradient(p, axis=0); an = np.arctan2(g[:, 1], g[:, 0]); br = ni.binary_closing(np.pad(flag(lambda t: t.get("bridge") not in (None, "no")), 9), iterations=2)[9:-9] & ~tun; one = ni.uniform_filter1d(flag(lambda t: t.get("oneway") == "yes" or t.get("junction") == "roundabout" or t.get("highway") == "motorway").astype(float), 9)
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
        nx = np.column_stack([np.sin(an), -np.cos(an)]); p = p + nx * (1.55 * (1 - np.clip(one, 0, 1)))[:, None]      # drive on the right
        p = np.column_stack([ni.gaussian_filter1d(p[:, 0], 1.3), ni.gaussian_filter1d(p[:, 1], 1.3)])      # a bus swings wide round a corner
        slope = np.abs(np.gradient(z)) / step; print(f"{k}: {u1 - u0:.0f} m, {i1 - i0 + 1} stops, tunnels {[round((f - e) * step) for e, f in tubes]}, bridges {br.mean() * 100:.1f}% (no deck {miss}), off road {(tag < 0).sum()}, steepest {slope.max() * 100:.0f}% at {p[slope.argmax()].round()}, off the ground {np.abs(np.where(br | inside, 0, z - zt)).max():.1f} m")
        q = np.column_stack([p * 8, z * 20]).round().astype("i4"); full.append(q); blob.append(np.diff(q, axis=0, prepend=np.zeros((1, 3), "i4"))); n.append(len(q)); meta.append(dict(id=k, line=line, stops=[[calls[i][0], int(max(0, left[where[i]]))] for i in range(i0, i1 + 1)], tubes=tubes)); out[k] = (top / 10).round().astype("u1")
    json.dump({m["id"]: dict(line=m["line"], km=round(float(np.hypot(*np.diff(q[:, :2] / 8, axis=0).T).sum()) / 1000, 1), stops=len(m["stops"]), tunnels=len(m["tubes"])) for m, q in zip(meta, full)}, open(RES / "trips.json", "w"), indent=1)
    B = np.vstack(blob); export.pack("trips", dict(p=export.split(np.vstack([B[:, 0], B[:, 1], B[:, 2]]).ravel().astype("i4")), v=np.concatenate([out[m["id"]] for m in meta]), n=np.array(n, "i4")), dict(trips=meta))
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
if __name__ == "__main__" and sys.argv[1] in ("fetch", "ways", "trips", "table"): globals()[sys.argv[1]]()
