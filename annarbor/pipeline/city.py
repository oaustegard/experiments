"""What the City of Ann Arbor publishes about its lots and its paving.

  python3 city.py fetch      raw/lots.pkl: lots with the year of the house, its living area and its use; raw/paving.pkl: driveways, walks and parking lots of 2023
  python3 city.py ground     work/homes/I_J_ground.pkl: the paving of each block, sorted into driveways of concrete and of asphalt, walks and parking lots by its shape and its colour in the picture of 2024

The table of lots also holds owners, addresses, prices and values. None of them is asked for."""
import json, pickle, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from multiprocessing import Pool
import numpy as np, shapely
from shapely.geometry import Polygon, box
from photos import *
LOTS = "https://a2mapseg.a2gov.org/a2arcgis/rest/services/Energov/AnnArborEnerGov/MapServer/13/query"; PAVING = "https://a2maps.a2gov.org/a2arcgis/rest/services/ImperviousSurfaces/MapServer/7/query"
def ask(u, tries=6, **q):
    for n in range(tries):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, urllib.parse.urlencode(q | dict(f="json")).encode(), {"User-Agent": "geodata-fetch/1.0"}), timeout=90))
            if "error" not in d: return d
            err = d["error"]
        except Exception as e: err = e
        time.sleep(2 * 2 ** n)
    raise RuntimeError(f"{u}: {err}")
def everything(u, fields):
    ids = sorted(ask(u, where="1=1", returnIdsOnly="true")["objectIds"]); part = [ids[k:k + 500] for k in range(0, len(ids), 500)]
    with ThreadPoolExecutor(4) as ex: rows = [f for d in ex.map(lambda q: ask(u, objectIds=",".join(map(str, q)), outFields=fields, outSR=EPSG), part) for f in d["features"]]
    if len(rows) != len(ids): raise RuntimeError(f"{len(rows)} of {len(ids)} rows")
    return rows
def shape(f):
    """Outline from rings: outer ones run clockwise, holes the other way."""
    R = [np.array(r)[:, :2] - ORIGIN for r in (f.get("geometry") or {}).get("rings", []) if len(r) > 3]; ccw = [shapely.LinearRing(r).is_ccw for r in R]; return shapely.union_all([Polygon(r).buffer(0) for r, c in zip(R, ccw) if not c]).difference(shapely.union_all([Polygon(r).buffer(0) for r, c in zip(R, ccw) if c]))
def fetch():
    t = time.time(); L = [(dict(year=int(a["yearbuilt"] or 0) if str(a["yearbuilt"] or "0").strip().isdigit() else 0, area=a["residentialArea"] or 0, use=a["LANDUSE"] or "", kind=str(a["propclass"] or ""), condo=a["Condo"]), shape(f)) for f in everything(LOTS, "yearbuilt,residentialArea,LANDUSE,propclass,Condo") for a in (f["attributes"],)]
    pickle.dump([(a, g) for a, g in L if not g.is_empty], open(RAW / "lots.pkl", "wb")); print(len(L), "lots", f"{time.time() - t:.0f}s", flush=True)
    P = [g for g in map(shape, everything(PAVING, "OBJECTID")) if not g.is_empty]; pickle.dump(P, open(RAW / "paving.pkl", "wb")); print(len(P), "pieces of paving", f"{time.time() - t:.0f}s")
def polys(g): return [q for q in (g.geoms if hasattr(g, "geoms") else [g]) if q.geom_type == "Polygon" and q.area > .3] if not g.is_empty else []
def flat(a): return shapely.union_all(polys(shapely.make_valid(a)))
def cut(op, a, b):
    """intersection or difference of two areas, on a grid that gets coarser when an outline crosses itself."""
    for g in (.01, .03, .07):
        try: return flat(op(flat(a), flat(b), grid_size=g))
        except shapely.errors.GEOSException: pass
    return op(flat(a).buffer(.02), flat(b).buffer(.02))
def sort_out(k):
    i, j = k; cv2.setNumThreads(1); b = box(i * C - 60, j * C - 60, i * C + C + 60, j * C + C + 60); F = pickle.load(open(WORK / "feat" / f"{i}_{j}.pkl", "rb")); roofs = [g.buffer(.3) for _, _, g in F["bld"]]; RT = shapely.STRtree(roofs); streets = [shapely.LineString(np.asarray(c)[:, :2]) for t, c in F["road"] if t["highway"] in ("residential", "tertiary", "secondary", "unclassified", "primary")]
    G = {q: [] for q in ("road", "drive", "sidewalk", "walk", "parking", "pool", "pad", "dark", "lot")}; lots = [(a, LOT[q][1]) for q in LT.query(b) for a in (LOT[q][0],)]; G["lot"] = [g for a, g in lots if a["area"] and g.area < 8000]
    grey = {}
    def tone(g):
        """Mean colour of a piece in the picture, its darker half left out: that is shade."""
        if g.is_empty: return None
        x0, y0, x1, y1 = g.bounds
        if max(x1 - x0, y1 - y0) > 150: x, y = g.representative_point().coords[0]; g = g.intersection(box(x - 40, y - 40, x + 40, y + 40)); x0, y0, x1, y1 = g.bounds
        q = Patch("2024Color", (x0, y0, x1, y1)); s = max(.25, np.sqrt((x1 - x0) * (y1 - y0) / 4000)); X, Y = np.meshgrid(np.arange(x0, x1, s), np.arange(y0, y1, s)); m = shapely.contains_xy(g, X, Y)
        if not q.ok or m.sum() < 12: return None
        v = q.read(np.column_stack([X[m], Y[m]])).astype("f4"); l = v.mean(1); return np.median(v[l >= np.median(l)], 0)
    ref = [t for s in streets[::3] if s.length > 30 for t in (tone(s.interpolate(.5, normalized=True).buffer(2.5)),) if t is not None]; street = np.median(ref, 0).mean() if len(ref) > 4 else 165.
    for q in PT.query(b):
        g = cut(shapely.intersection, PAVE[q], b); on = [roofs[n] for n in RT.query(g, "intersects")]; g = cut(shapely.difference, g, shapely.union_all(on)) if on else g       # some outlines cross themselves
        wide = g.buffer(-1.15, join_style="mitre").buffer(1.16, join_style="mitre"); wide = cut(shapely.intersection, wide, g)       # what a car can stand on
        for p in polys(cut(shapely.difference, g, wide)): G["walk"].append(p)
        room = cut(shapely.intersection, wide.buffer(-4.5).buffer(5, join_style="mitre"), wide) if wide.area > 420 else wide       # yards and car parks, apart from the paths that run into them
        for p in polys(room) + polys(cut(shapely.difference, wide, room)):
            t = tone(p.buffer(-.25)); asphalt = t is not None and (t.mean() < street * 1.13); big = p.area > 420 and not any(a["area"] and g2.area < 4000 and g2.contains(p.representative_point()) for a, g2 in lots)
            asphalt = asphalt or p.area > 900 and any(np.hypot(*(np.array(p.representative_point().coords[0]) - at[:2])) < at[2] for at in area.ASPHALT)
            G["parking" if big and asphalt else "dark" if asphalt else "drive"].append(p)
    (WORK / "homes").mkdir(exist_ok=True); pickle.dump(G, open(WORK / "homes" / f"{i}_{j}_ground.pkl", "wb")); return k, {q: (len(v), round(sum(p.area for p in v))) for q, v in G.items() if v}
if __name__ == "__main__":
    import region
    cmd, *a = sys.argv[1:]
    if cmd == "fetch": fetch()
    else:
        LOT = pickle.load(open(RAW / "lots.pkl", "rb")); LT = shapely.STRtree([g for _, g in LOT]); PAVE = pickle.load(open(RAW / "paving.pkl", "rb")); PT = shapely.STRtree(PAVE); K = [tuple(map(int, q.split(","))) for q in a] or region.candidates(); t = time.time(); S = {}
        with Pool(int(os.environ.get("JOBS", 4))) as p:
            for k, n in p.imap_unordered(sort_out, K):
                for q, v in n.items(): S[q] = S.get(q, 0) + v[1]
        print(len(K), "blocks; square metres", S, f"{time.time() - t:.0f}s")
