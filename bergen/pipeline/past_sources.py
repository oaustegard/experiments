"""When the buildings around Flatøy were built, read from the open property register. Run it with AREA=flatoy, after past.py.
Downloads the building register (Matrikkelen - Bygningspunkt) and the register of old buildings (SEFRAK) for the municipalities of Alver and Bergen from Geonorge, finds the entry of every
building on the page, dates it by the rule below and compares that with past.json. Writes results/past.json.

The open register holds no building years. It does say how an entry came about: "Massivregistrering" marks the buildings that were there when the register was set up around 1983, and every
later building got the next number of a block handed to its municipality, so numbers rise with time. The aerial photographs of 21 June 1996 (wideroe.py) show where that date falls: buildings
with numbers up to about 12,501,000 are on them, those from 19 million on are not. The dates of plot surveys nearby put the blocks from 19 million on in 1997 and later.
That number is not when a house was built: many that stood before 1983 were entered late, with a higher number. past.json has the classes after checking them by eye against the photographs and
the map of 1984, which was checked in the field that year. Its `late1984` lists the houses put back because that map shows them, or because their plot has a lower number than the newest plots
whose houses are on it. In the squares around, the program went by the plot numbers alone. For the years before the register it has houses matched to the symbols of two maps, 1:25,000
sheets with ids 6598 (surveyed 1926 to 1931) and 6599 (revised in 1947) in Kartverket's collection of historical maps. The symbols were found by template matching, checked by eye and
matched to the nearest dwelling from before the register within 26 m; the 1984 map is id 12163."""
import io, json, re, urllib.request, zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely
from common import *
import past
SETS = dict(MatrikkelenBygning="24d7e9d1-87f6-45a0-b38e-3447f8d7f9a1", Sefrakbygninger="93f06149-037c-48cf-b294-d166f65b6838"); TOWNS = dict(Alver="4631", Bergen="4601"); O = (297300., 6701100.); DIR = RAW / "register"

def fetch(name, town):
    f = DIR / f"{town}_{name}.zip"
    if not f.exists():
        order = {"orderLines": [{"metadataUuid": SETS[name], "areas": [{"code": TOWNS[town], "type": "kommune", "name": town}], "formats": [{"name": "GML"}], "projections": [{"code": "25832", "name": "EUREF89 UTM sone 32, 2d", "codespace": "http://www.opengis.net/def/crs/EPSG/0/25832"}]}]}
        r = urllib.request.Request("https://nedlasting.geonorge.no/api/order", json.dumps(order).encode(), {"Content-Type": "application/json"}); d = json.load(urllib.request.urlopen(r, timeout=60))
        DIR.mkdir(parents=True, exist_ok=True); f.write_bytes(urllib.request.urlopen(d["files"][0]["downloadUrl"], timeout=180).read())
    return f
def records(f, tag):
    """The entries of one kind near Flatøy, each as a function that gives the text of a field."""
    with zipfile.ZipFile(f) as z, z.open(next(n for n in z.namelist() if n.endswith(".gml"))) as g:
        for s in re.split(rf"(?=<app:{tag} gml:id)", io.TextIOWrapper(g, "utf-8", errors="replace").read())[1:]:
            m = re.search(r"<gml:pos>([\d.]+) ([\d.]+)", s); p = (float(m[1]) - O[0], float(m[2]) - O[1]) if m else None
            if p and MID[0] < p[0] < MID[2] and MID[1] < p[1] < MID[3]: yield p, lambda t, s=s: (re.search(rf"<app:{t}>([^<]*)<", s) or ["", ""])[1]
def since(nr, how):
    """0 = stood when the register began, 1 = up to June 1996, 2 = later."""
    if how.startswith("Massiv") and nr < 299e6 or how.startswith("Generert") or 100e6 < nr < 200e6 or nr < 5e6: return 0
    return 1 if nr < 9.9e6 or 12e6 < nr < 12.501e6 or 13e6 < nr < 13.0104e6 or 14e6 < nr < 14.6e6 else 2

if __name__ == "__main__":
    with ThreadPoolExecutor(4) as x: F = dict(zip([(n, t) for n in SETS for t in TOWNS], x.map(lambda a: fetch(*a), [(n, t) for n in SETS for t in TOWNS])))
    feet = past.footprints(); tree = shapely.STRtree(feet); c = np.array([g.centroid.coords[0] for g in feet]); island = (c[:, 0] > -3050) & (c[:, 0] < -1480) & (c[:, 1] > 14700) & (c[:, 1] < 17130); found = {}; links = {}
    for town, reach in (("Alver", 8), ("Bergen", 6)):         # each entry has a point, normally inside the building: the nearest pairs first
        E = [(p, int(g("bygningsnummer") or 0), g("opprinnelse")) for p, g in records(F["MatrikkelenBygning", town], "Bygning")]; pt = shapely.points([e[0] for e in E]); used = set(); n = len(found)
        i, j = tree.query(pt, predicate="dwithin", distance=reach); d = shapely.distance(pt[i], np.array(feet, object)[j]); far = shapely.distance(pt[i], shapely.points(c[j]))
        for k in np.lexsort((far, d)):
            if i[k] not in used and j[k] not in found: found[int(j[k])] = E[i[k]][1:]; used.add(i[k])
        links[town] = len(found) - n
    old = [p for t in TOWNS for p, g in records(F["Sefrakbygninger", t], "KulturminneBygning") if CORE[0] < p[0] < CORE[2] and CORE[1] < p[1] < CORE[3]]
    T = past.T; done = np.array([h[2] for h in T["houses"]]); rule = np.array([since(*found[k]) if k in found else -1 for k in range(len(feet))]); known = rule >= 0; dated = [v for v in T["cells"].values() if set(v) - {"1"}]      # squares without register entries keep all their houses
    three = lambda a: [int((a == k).sum()) for k in range(3)]
    R = dict(buildings=len(feet), linked=links, not_in_register=int((~known).sum()), classes=three(done), island=three(done[island]), rule_agrees=int((rule == done)[known].sum()), rule_differs=int((rule != done)[known].sum()), sefrak_entries=len(old),
             symbols={y: dict(Counter(q[0] for q in v)) for y, v in T["symbols"].items()}, around={k: v for k, v in sorted(Counter("".join(dated)).items())}, squares_around=len(dated), late_1984={k: len(v) for k, v in T["late1984"].items() if isinstance(v, list)}, plot_rule=T["plot_rule"], years={})
    for y in (1931, 1947, 1984, 1996):
        a, m = past.unpack(past.DST / f"{y}.bin.gz"); q = R["years"][y] = dict(standing=int(np.unpackbits(a["stand"])[:len(feet)].sum()), put_back=len(a.get("x_zb", [])), trees=int(np.unpackbits(a["tree"]).sum()) + a.get("sown", np.zeros((2, 0))).size // 12, kb=round(sum(f.stat().st_size for f in past.DST.glob(f"{y}*")) / 1e3))
        if "z" in a: w = m["relief"]; z = np.cumsum(past.join(a["z"], "<i2").reshape(w["h"], w["w"]), 1, dtype="i2"); r0, c0 = int((past.Y1 - w["box"][3]) / 2), int((w["box"][0] - past.X0) / 2); d = np.abs(z / 50 - past.Z[r0:r0 + w["h"], c0:c0 + w["w"]])[(z != -32768)]; d = d[d > .1]; q |= dict(ground_ha=round(d.size * 4 / 1e4, 1), ground_m=[round(float(v), 1) for v in np.percentile(d, [50, 90, 100])])
    (ROOT / "results" / "past.json").write_text(json.dumps(R, indent=1)); print(json.dumps(R))
