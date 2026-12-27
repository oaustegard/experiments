"""The map, read once and cut up by block. Needs overture.py, osmus.py and the ground from rasters.py.

  python3 mapdata.py      work/feat/I_J.pkl, what lies within 120 m of each block; work/roads.pkl, all roads, for grade.py; work/places.json

Kinds: bld (id, tags, polygon), road (tags, line), bridge (tags, line), wire (tags, line), pier (polygon), area (tags, polygon), water (kind, polygon, level or None for a river),
lamp (x, y), signal (x, y), rail (tags, line). Tags are OpenStreetMap's; a road's come from Overture's segment, with lanes, sidewalk, lighting and surface from OpenStreetMap itself."""
import json, pickle, sys, time
import numpy as np, pyarrow.parquet as pq, shapely, shapely.ops
from shapely.geometry import LineString, box
from common import *
import region

# Widths in metres: American lanes are wide (3.3 to 3.7 m)
WID = dict(motorway=11, trunk=10.5, primary=10, secondary=9, tertiary=8, unclassified=6.6, residential=7.2, living_street=5.5, service=4, road=6, motorway_link=5.5, trunk_link=5.5, primary_link=5.5, secondary_link=5.2, tertiary_link=5.2)
FOOT = dict(footway=1.7, path=1.5, cycleway=3, steps=2, pedestrian=5, track=3, bridleway=1.8)
LANE = dict(motorway=3.7, trunk=3.6, primary=3.4, secondary=3.4)
def width(t):
    h = t.get("highway")
    if h not in WID: return 1.8 if t.get("footway") == "sidewalk" else FOOT.get(h, 0)
    if h == "service": return dict(driveway=3.2, parking_aisle=6, alley=4.4).get(t.get("service"), 4.6)
    try: n = float(str(t.get("lanes", 0)).split(";")[0])
    except ValueError: n = 0
    one = t.get("oneway") in ("yes", "-1", "1") or h == "motorway"
    if n: return max(3.6 if one else 5.4, n * LANE.get(h, 3.3) + (.8 if n < 3 else .4)) + (1.5 if h == "motorway" else 0)
    return max(WID[h] * (.72 if one and not h.endswith("_link") and h != "motorway" else 1), 3.6)
def polys(g):
    if g is None or g.is_empty: return []
    if g.geom_type == "Polygon": return [g]
    return [q for p in g.geoms for q in polys(p)] if hasattr(g, "geoms") else []
def table(ty, cols):
    d = pq.read_table(RAW / f"ov_{ty}.parquet", columns=[*cols, "geometry"]).to_pandas(); g = shapely.from_wkb(d.geometry.values); c = shapely.get_coordinates(g); g = shapely.set_coordinates(g, np.column_stack(region.proj(c[:, 0], c[:, 1]))); k = CELLS.query(g, predicate="intersects")[0]; k = np.unique(k); return d.iloc[k].drop(columns="geometry").to_dict("records"), g[k]
val = lambda v: v is not None and not (isinstance(v, float) and np.isnan(v))
name = lambda r: (r.get("names") or {}).get("primary") if isinstance(r.get("names"), dict) else None
def cuts(L, *rules):
    """The places along a segment where one of its rules begins or ends."""
    return sorted({0., 1., *(float(v) for r in rules if r is not None for q in r if q.get("between") is not None for v in q["between"])})
def rule(r, m):
    """The entries of a rule that hold at the place m along the segment."""
    return [q for q in r if q.get("between") is None or q["between"][0] <= m <= q["between"][1]] if r is not None else []
def roads():
    O = pq.read_table(RAW / "osm_highways.parquet").to_pandas().set_index("id"); O = O[~O.index.duplicated()]; O = {k: {a: b for a, b in v.items() if isinstance(b, str)} for k, v in O.to_dict("index").items()}
    R, G = table("segment", ["id", "names", "subtype", "class", "subclass", "road_surface", "road_flags", "rail_flags", "level_rules", "access_restrictions", "sources"]); road, rail, n = [], [], 0
    for r, g in zip(R, G):
        if r["subtype"] == "road" and r["class"] == "unknown" and name(r) in getattr(area, "REBUILT", ()): r["class"] = "tertiary"        # closed for works when the map was made
        if r["subtype"] not in ("road", "rail") or r["class"] == "unknown" and r["subtype"] == "road" or g.geom_type != "LineString": continue
        F, V = r["road_flags"] if r["subtype"] == "road" else r["rail_flags"], r["level_rules"]; F = F if val(F) else None; V = V if val(V) else None; way = [(int(s["record_id"][1:].split("@")[0]), s.get("between")) for s in r["sources"] if s["dataset"] == "OpenStreetMap" and s["record_id"] and s["record_id"][0] == "w"] if val(r["sources"]) else []
        at = cuts(g, F, V, [dict(between=b) for _, b in way if b is not None])
        for a, b in zip(at[:-1], at[1:]):
            l = shapely.ops.substring(g, a, b, normalized=True) if len(at) > 2 else g
            if l.geom_type != "LineString" or l.length < .3: continue
            m = (a + b) / 2; f = {v for q in rule(F, m) for v in q["values"]}; lev = max([q["value"] for q in rule(V, m)] or [0], key=abs); o = next((O[w] for w, q in way if w in O and (q is None or q[0] <= m <= q[1])), {}); c = np.asarray(l.coords)[:, :2]
            t = dict(layer=str(lev)) if lev else {}
            if "is_bridge" in f: t["bridge"] = "yes"
            if f & {"is_tunnel", "is_indoor"} or "is_covered" in f and lev < 0: t["tunnel"] = "yes"
            if r["subtype"] == "rail":
                if "tunnel" not in t and lev >= 0 and not f & {"is_abandoned", "is_disused", "is_under_construction", "is_razed"}: rail.append(({**t, "railway": r["class"]}, c))
                continue
            if f & {"is_under_construction", "is_abandoned"}: continue
            h = r["class"]; h += "_link" if (r["subclass"] == "link" or "is_link" in f) and h in ("motorway", "trunk", "primary", "secondary", "tertiary") else ""; t["highway"] = h
            for k in ("lanes", "sidewalk", "lit", "surface", "oneway", "maxspeed"):
                if k in o: t[k] = o[k]
            if "oneway" not in t and val(r["access_restrictions"]) and any(q["access_type"] == "denied" and q.get("when") and q["when"].get("heading") == "backward" and not val(q["when"].get("mode")) for q in r["access_restrictions"]): t["oneway"] = "yes"
            if val(r["subclass"]) and r["subclass"] != "link": t["service" if h == "service" else "footway"] = r["subclass"]
            if "surface" not in t and val(r["road_surface"]): s = rule(r["road_surface"], m); t.update(surface=s[0]["value"]) if s and s[0]["value"] != "unknown" else None
            if name(r): t["name"] = name(r)
            if t.get("lanes"): n += 1
            road.append((t, c))
    print(len(road), "road pieces,", n, "with a lane count,", len(rail), "of rail", flush=True); return road, rail
# Bridges that the map draws too short: a place on the deck, and the metres missing at the west and the east end. Their decks are also tilted to meet the road at both ends (cells.py span)
SHORT = area.SHORT
def longer(R):
    R = list(R)
    for x, y, west, east in SHORT:
        near = lambda q, f: min((k for k, (t, c) in enumerate(R) if f(t)), key=lambda k: LineString(R[k][1]).distance(shapely.Point(q))); b = near((x, y), lambda t: t.get("bridge") and t.get("highway") in WID and t.get("name")); t, c = R[b]; c = c if c[0, 0] < c[-1, 0] else c[::-1]; add = []
        for end, m in ((c[0], west), (c[-1], east)):
            k = near(end, lambda q: q.get("name") == t["name"] and not q.get("bridge")); u, l = R[k]; flip = np.hypot(*(l[0] - end)) > np.hypot(*(l[-1] - end)); l = LineString(l[::-1] if flip else l)
            if l.length < m + 1 or l.distance(shapely.Point(end)) > .1: raise SystemExit(f"the road beside the bridge at {x}, {y} is not as expected")
            add.append(np.asarray(shapely.ops.substring(l, 0, m).coords)[1:]); rest = np.asarray(shapely.ops.substring(l, m, l.length).coords); R[k] = (u, rest[::-1] if flip else rest)
        one = np.vstack([add[0][::-1], c, add[1]]); R[b] = ({**t, "meet": 1}, one if R[b][1][0, 0] < R[b][1][-1, 0] else one[::-1])
    return R
def joined(B):
    """Pieces of one bridge that follow each other become one line, so that its deck has no steps."""
    by = {}; out = []
    for t, c in B: by.setdefault((t.get("highway") or "rail", t.get("name"), t.get("lanes"), t.get("oneway"), t.get("layer")), []).append((t, LineString(c)))
    for v in by.values():
        g = shapely.line_merge(shapely.multilinestrings([l for _, l in v])); out += [(v[0][0], np.asarray(l.coords)) for l in (g.geoms if hasattr(g, "geoms") else [g])]
    return out
def tags(r): return {k: v for k, v in r["source_tags"]} if val(r.get("source_tags")) else {}
def read():
    t0 = time.time(); F = {}; say = lambda *a: print(*a, f"{time.time() - t0:.0f}s", flush=True)
    F["road"], F["rail"] = roads(); F["road"] = longer(F["road"]); F["bridge"] = joined([(t, c) for t, c in F["road"] + F["rail"] if t.get("bridge") and not t.get("tunnel")]); F["road"] = daylight(F["road"])
    R, G = table("building", ["id", "names", "sources", "level", "height", "is_underground", "num_floors", "class", "subtype", "roof_shape", "roof_color", "facade_color"]); F["bld"] = []
    for r, g in zip(R, G):
        if r["is_underground"] is True or val(r["level"]) and r["level"] < 0: continue
        t = dict(building=r["class"] if val(r["class"]) else "yes", src=r["sources"][0]["dataset"][:4] if val(r["sources"]) else "")
        for k, q in (("height", "height"), ("num_floors", "building:levels"), ("roof_shape", "roof:shape"), ("roof_color", "roof:colour"), ("facade_color", "building:colour")):
            if val(r[k]): t[q] = r[k]
        if val(r["subtype"]) and not val(r["class"]): t["building"] = dict(residential="residential", religious="church", education="school", medical="hospital", commercial="commercial", industrial="industrial", outbuilding="shed", agricultural="barn", civic="civic").get(r["subtype"], "yes")
        if name(r): t["name"] = name(r)
        for k, p in enumerate(polys(shapely.make_valid(g))):
            if p.area > 8: F["bld"].append((r["id"][:18] + (f"_{k}" if k else ""), t, p))
    say("buildings", len(F["bld"]), {k: sum(t["src"] == k for _, t, _ in F["bld"]) for k in ("Open", "Micr", "Esri", "Goog")})
    F["area"], F["water"], F["pier"], F["wire"], F["lamp"], F["signal"] = [], [], [], [], [], []
    for ty in ("land", "land_use", "infrastructure"):
        for r, g in zip(*table(ty, ["subtype", "class", "source_tags", "level"])):
            t = tags(r); k = r["class"]; ug = t.get("location") == "underground" or val(r["level"]) and r["level"] < 0
            if g.geom_type == "Point":
                if k == "street_lamp": F["lamp"].append(g)
                elif k == "traffic_signals": F["signal"].append(g)
                continue
            if g.geom_type.endswith("LineString"):
                if k in ("power_line", "minor_line") and not ug: F["wire"].append((dict(power="line" if k == "power_line" else "minor_line"), g))
                elif k == "pier": F["pier"].append(g.buffer(1.3, cap_style="flat"))
                continue
            if ug: continue
            if k == "pier": F["pier"] += polys(shapely.make_valid(g)); continue
            t["kind"] = k
            if k in ("water_hazard", "lateral_water_hazard"): continue      # these are in the water theme as well
            if k in ("protected_landscape_seascape", "nature_reserve", "national_park", "residential", "school", "university", "religious", "island", "islet", "land", "archipelago", "military", "hospital", "parking_space"): continue
            F["area"] += [(t, p) for p in polys(shapely.make_valid(g)) if p.area > 12]
    say({k: len(v) for k, v in F.items()})
    # standing water has one level, the median of the survey well inside it; a river falls along its course, and cells.py reads its level off the survey place by place
    for r, g in zip(*table("water", ["subtype", "class", "source_tags", "is_intermittent"])):
        if r["is_intermittent"] is True or r["class"] in ("basin", "wastewater", "drain", "ditch", "ocean", "bay", "waterfall", "spring") and tags(r).get("intermittent") == "yes" or r["class"] in ("ocean", "bay", "wastewater"): continue
        for p in polys(shapely.make_valid(g)):
            kind = "pool" if r["class"] == "swimming_pool" else "river" if r["class"] in ("river", "canal", "stream") else "lake"
            if p.area > (25 if kind == "pool" else 150): p = p.simplify(.4); F["water"].append((kind, p, None if kind == "river" else level(p)))
    F["water"] = [w for w in F["water"] if w[0] == "river" or w[2] is not None]
    say("water", {k: sum(q[0] == k for q in F["water"]) for k in ("pool", "river", "lake")}); return F
def daylight(R):
    """Drops the tunnels, except short ones with no road above them: the road under a railway, which grade.py lays level between its two ends."""
    on = [(t, LineString(c)) for t, c in R if not t.get("tunnel") and t.get("footway") != "sidewalk"]; T = shapely.STRtree([l for _, l in on]); out, kept = [], [0, 0]
    for t, c in R:
        if t.get("tunnel"):
            l = LineString(c); mid = shapely.ops.substring(l, .15, .85, normalized=True); kept[1] += 1
            if l.length > 90 or len(T.query(mid, "intersects")): continue
            t = {k: v for k, v in t.items() if k != "tunnel"} | {"under": 1}; kept[0] += 1
        out.append((t, c))
    print("tunnels kept as roads", kept[0], "of", kept[1]); return out
def level(p):
    from cells import burn, raw
    x0, y0, x1, y1 = [int(v) for v in p.bounds]; W = (x0 - 1, y0 - 1, x1 + 2, y1 + 2); a = raw("dtm", W); m = burn([p.buffer(-3)], W); m = m if m.sum() > 9 else burn([p], W); v = a[m & np.isfinite(a)]; return round(float(np.median(v)), 2) if len(v) else None
def split(F):
    """One file for each block with everything within 120 m of it."""
    (WORK / "feat").mkdir(exist_ok=True); K = region.candidates(); B = shapely.STRtree([box(i * C - 120, j * C - 120, i * C + C + 120, j * C + C + 120) for i, j in K]); out = [{k: [] for k in F} for _ in K]
    geo = dict(bld=lambda v: v[2], road=lambda v: LineString(v[1]), bridge=lambda v: LineString(v[1]), rail=lambda v: LineString(v[1]), wire=lambda v: v[1], area=lambda v: v[1], water=lambda v: v[1])      # a long river is cut to what each block needs
    for k, V in F.items():
        if not V: continue
        a, b = B.query(np.array([geo.get(k, lambda v: v)(v) for v in V], object), predicate="intersects")
        for x, y in zip(a, b):
            v = V[x]
            if k == "water" and v[1].area > 2e4: out[y][k] += [(v[0], q, v[2]) for q in polys(shapely.make_valid(v[1].intersection(B.geometries[y]))) if q.area > 1]
            else: out[y][k].append(v)
    for (i, j), v in zip(K, out): pickle.dump(v, open(WORK / "feat" / f"{i}_{j}.pkl", "wb"))
def places():
    out = []
    for r in pq.read_table(RAW / "ov_division.parquet", columns=["subtype", "class", "names", "population", "geometry"]).to_pandas().to_dict("records"):
        k = dict(locality=1, borough=1, macrohood=2, neighborhood=2, microhood=3).get(r["subtype"]); g = shapely.from_wkb(r["geometry"])
        if k is None or not name(r) or g.geom_type != "Point": continue
        x, y = map(float, region.proj(g.x, g.y)); out.append([name(r), round(x), round(y), 0 if name(r) == area.MAIN else k + (r["class"] in ("hamlet", "village") and k == 1)])
    (WORK / "places.json").write_text(json.dumps(out, ensure_ascii=False)); print(len(out), "place names", [p[0] for p in out[:12]])
if __name__ == "__main__":
    CELLS = shapely.STRtree([box(i * C - 120, j * C - 120, i * C + C + 120, j * C + C + 120) for i, j in region.candidates()]); t = time.time(); places(); F = read(); pickle.dump(F["road"], open(WORK / "roads.pkl", "wb")); split(F); s = [p.stat().st_size for p in (WORK / "feat").glob("*.pkl")]; print(len(s), "blocks,", round(sum(s) / 1e6), "MB", f"{time.time() - t:.0f}s")
