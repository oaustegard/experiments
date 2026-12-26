"""The short carriageways that the traffic lines lack: where a road splits in two, one half was often under the shortest length that extras.py and routes.py keep, and the cars vanished there.

  node lanes.mjs PAGE loose > loose.json; python3 links.py loose.json        adds to links.json, which lanes.mjs reads (OpenStreetMap contributors, ODbL). Repeat both until no piece is added; delete links.json to start afresh.

From every loose end the one-way roads of OpenStreetMap are followed, straight on where there is a choice, to the next line, a two-way road, a roundabout, a tunnel or the edge of the boxes that have cars of their own. Knarvik's pieces of the E39 are named by hand."""
import json, sys, time, urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from pyproj import Transformer
from common import ORIGIN, EPSG, UA
from region import HERO

GEO, LOCAL = Transformer.from_crs(EPSG, 4326, always_xy=True), Transformer.from_crs(4326, EPSG, always_xy=True)
KIND = tuple(h + s for h in ("motorway", "trunk", "primary", "secondary", "tertiary") for s in ("", "_link")); BOX, CAP, NEAR = 110, 2500, 8.
KNARVIK = {"68046623": "ring", "192465355": "ring", "68278061": "two", "746466531": "one", "746466532": "one", "81084997": "one", "81084999": "one"}     # the two roundabouts, the road between them and their arms
SHORT = {"1570137805": (9264, 11086), "1497451563": (2345, -5081)}     # two-way pieces between two dual carriageways: both lanes found their way across, along the same line
W, seen = {}, set(); LINKS = Path(__file__).with_name("links.json")
gap = lambda a, b: float(np.hypot(a[0] - b[0], a[1] - b[1])); ang = lambda a, b: np.arctan2(b[1] - a[1], b[0] - a[0]); wrap = lambda a: abs((a + np.pi) % (2 * np.pi) - np.pi)

def fetch(q):
    a, b = (GEO.transform(ORIGIN[0] + q[0] + d, ORIGIN[1] + q[1] + d) for d in (-BOX, BOX)); url = "https://api.openstreetmap.org/api/0.6/map?bbox=%.6f,%.6f,%.6f,%.6f" % (*a, *b)
    for i in range(4):
        try: return ET.fromstring(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=30).read())
        except Exception as e: print("retry", q, repr(e)[:80], file=sys.stderr); time.sleep(2 * i + 2)
    raise SystemExit(f"no map around {q}")
def load(P):
    P = [q for q in {(round(x), round(y)) for x, y in P} if q not in seen]; seen.update(P)
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(fetch, P):
            N = {n.get("id"): (float(n.get("lon")), float(n.get("lat"))) for n in r.iter("node")}
            for w in r.iter("way"):
                t = {k.get("k"): k.get("v") for k in w.iter("tag")}; ids = [d.get("ref") for d in w.iter("nd")]
                if t.get("highway") not in KIND or len(ids) < 2: continue
                x, y = LOCAL.transform(*zip(*[N[i] for i in ids])); p = [(round(a - ORIGIN[0], 2), round(b - ORIGIN[1], 2)) for a, b in zip(x, y)]
                ring = t.get("junction") in ("roundabout", "circular"); W[w.get("id")] = dict(p=p[::-1] if t.get("oneway") == "-1" else p, ring=ring, one=ring or t.get("oneway") in ("yes", "-1") or t["highway"] == "motorway", t=t)
    return len(P)
def follow(q, d, on, ends):
    """The way on from q in the direction d (or back, against the traffic), what it ends at, and for each step whether it is on a two-way road and on a bridge."""
    q = min((v for w in W.values() for v in w["p"]), key=lambda v: gap(v, q)); path, two, deck, L, l2 = [q], [], [], 0., 0.
    if not on: d += np.pi
    while L < CAP:
        q = path[-1]; here = [w for w in W.values() if q in w["p"]]
        if any(a < q[0] < c and b < q[1] < e for a, b, c, e in sum(HERO.values(), [])): return path, two, deck, "edge of the centre or of Flatøy"
        if two and any(w["ring"] for w in here): return path, two, deck, "roundabout"
        if two and min(gap(q, e) for e in ends) < NEAR: return path, two, deck, "line"
        C = []
        for w in here:
            for p in ([w["p"]] if on else [w["p"][::-1]]) if w["one"] else [w["p"], w["p"][::-1]]:
                i = p.index(q)
                if not w["ring"] and i < len(p) - 1: C.append((wrap(ang(p[i], p[i + 1]) - d), i, p, w))
        C = sorted([c for c in C if c[0] < 1.2], key=lambda c: c[0] + .3 * c[3]["t"]["highway"].endswith("_link"))
        if not C: return path, two, deck, "nothing"
        _, i, p, w = C[0]; l = gap(p[i], p[i + 1])
        if w["t"].get("tunnel", "no") != "no": return path, two, deck, "tunnel"
        if not w["one"]:
            l2 += l
            if l2 > 160: k = two.index(True); return path[:k + 1], two[:k], deck[:k], "two-way road"      # long enough to be a line of its own
        L += l; d = ang(p[i], p[i + 1]); path.append(p[i + 1]); two.append(not w["one"]); deck.append(w["t"].get("bridge", "no") != "no")
    return path, two, deck, "too far"

def main():
    D = json.load(open(sys.argv[1])); load([e["at"] for e in D["loose"]] + [(-995, 16890), (-1177, 16804), *SHORT.values()])
    for _ in range(8):
        F = [follow(e["at"], e["dir"], e["on"], D["starts" if e["on"] else "ends"]) for e in D["loose"]]
        if not load([p[-1] for p, *_, end in F if end == "nothing" and len(p) > 1]): break
    out, count = json.loads(LINKS.read_text())["region"] if LINKS.exists() else [], {}
    for e, (p, two, deck, end) in zip(D["loose"], F):
        end = end if len(p) > 1 else "no carriageway"; count[end] = count.get(end, 0) + 1; print("%6d %6d" % tuple(e["at"]), "on  " if e["on"] else "back", "%4.0f m" % sum(map(gap, p, p[1:])), end, file=sys.stderr)
        if end in ("no carriageway", "nothing", "too far"): continue
        if not e["on"]: p, two, deck = p[::-1], two[::-1], deck[::-1]
        cut = [0] + [k for k in range(1, len(two)) if two[k] != two[k - 1]] + [len(two)]
        for a, b in zip(cut, cut[1:]):
            q = dict(fast=e["fast"], one=not two[a], p=p[a:b + 1], bridge=[int(any(deck[max(a, k - 1):min(b, k + 1)])) for k in range(a, b + 1)]); near = lambda u, v: gap(u[0], v[0]) < 12 and gap(u[-1], v[-1]) < 12
            same = next((o for o in out if o["one"] == q["one"] and (near(o["p"], q["p"]) or not q["one"] and near(o["p"][::-1], q["p"]))), None)      # one missing piece between two loose ends, found from both
            if same and len(same["p"]) >= len(q["p"]): continue
            if same: out.remove(same)
            out.append(q)
    for k in SHORT:
        if not any(q["p"] == [list(v) for v in W[k]["p"]] for q in out): out.append(dict(fast=True, one=False, p=[list(v) for v in W[k]["p"]], bridge=[0] * len(W[k]["p"])))
    miss = [k for k in KNARVIK if k not in W]; assert not miss, f"gone from OpenStreetMap: {miss}"
    LINKS.write_text("{\"region\": [\n" + ",\n".join(json.dumps(q) for q in out) + "\n],\n\"flatoy\": [\n" + ",\n".join(json.dumps(dict(way=k, one=v == "one", p=W[k]["p"])) for k, v in KNARVIK.items()) + "\n]}\n"); print(count, len(out), "pieces", file=sys.stderr)
main()
