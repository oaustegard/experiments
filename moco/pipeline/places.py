"""Writes the page's list of named places (js/places.js) from latitudes and longitudes.

Each place is seen from the air: the camera stands `back` metres from the target on the compass bearing it looks along, `up` metres above the target's ground."""
import json
import numpy as np
from common import *
import region
#  id, name, latitude, longitude, looking towards (compass degrees), back, up, height of the point looked at
GROUPS = [("Bethesda and Chevy Chase", [
    ("bethesda", "Downtown Bethesda", 38.9843, -77.0945, 25, 620, 210, 20), ("chevychase", "Chevy Chase Circle", 38.9677, -77.0770, 330, 330, 130, 0), ("nih", "National Institutes of Health", 39.0010, -77.1025, 340, 700, 230, 10), ("temple", "Washington D.C. Temple", 39.0140, -77.0656, 150, 230, 75, 35)]),
  ("Along the Potomac", [
    ("glenecho", "Glen Echo Park", 38.9667, -77.1385, 330, 380, 130, 5), ("greatfalls", "Great Falls", 38.9985, -77.2530, 345, 520, 120, 0), ("potomac", "Potomac Village", 39.0182, -77.2086, 315, 420, 150, 0), ("seneca", "Riley's Lock and Seneca Creek", 39.0690, -77.3408, 20, 420, 130, 0)]),
  ("Upcounty", [
    ("poolesville", "Poolesville", 39.1459, -77.4169, 300, 600, 170, 0), ("whitesferry", "White's Ferry", 39.15475, -77.52070, 318, 150, 60, 0), ("sugarloaf", "Sugarloaf Mountain", 39.2628, -77.3935, 335, 1500, 260, 0)]),
  ("Washington", [
    ("cathedral", "Washington National Cathedral", 38.9306, -77.0708, 70, 330, 130, 35), ("georgetown", "Georgetown", 38.9050, -77.0640, 60, 560, 170, 0), ("rockcreek", "Rock Creek at Peirce Mill", 38.9402, -77.0520, 340, 330, 120, 0), ("dupont", "Dupont Circle", 38.9097, -77.0434, 315, 420, 160, 0), ("lincoln", "Lincoln Memorial", 38.8893, -77.0502, 262, 420, 90, 15), ("monument", "Washington Monument", 38.88948, -77.03524, 80, 520, 90, 70), ("whitehouse", "White House", 38.89768, -77.03655, 20, 230, 55, 8), ("capitol", "United States Capitol", 38.88981, -77.00905, 115, 330, 85, 35)])]
if __name__ == "__main__":
    W = np.load(RAW / "wide.npy", mmap_mode="r"); z = lambda x, y: float(W[int((region.WIDE[3] - y) / 10), int((x - region.WIDE[0]) / 10)]); have = {tuple(b) for b in region.candidates()} if not isinstance(region.candidates(), dict) else set(region.candidates()); out = []
    for head, L in GROUPS:
        for n, (k, name, la, lo, b, back, up, h) in enumerate(L):
            x, y = map(float, region.proj(lo, la)); u, v = np.sin(np.radians(b)), np.cos(np.radians(b)); g = z(x, y); cx, cy = x - u * back, y - v * back; inside = (int(x // C), int(y // C)) in have
            print(f"{k:12s} block {int(x // C)}_{int(y // C)} {'ok' if inside else 'NOT IN THE AREA'} ground {g:.0f}, camera ground {z(cx, cy):.0f}"); 
            if inside: out.append(dict(**({"head": head} if n == 0 or not any(o.get("_h") == head for o in out) else {}), id=k, name=name, mode="fly", p=[round(cx), round(cy), round(max(g + up, z(cx, cy) + 60))], look=[round(x), round(y), round(g + h)], _h=head))
    (WEB / "js/places.js").write_text("// Named places: where the camera stands and what it looks at, in metres from the origin (x east, y north, z up). Written by pipeline/places.py in oaustegard/experiments/moco.\nexport const PLACES = [\n" + "".join("  " + json.dumps({k: v for k, v in o.items() if k != "_h"}) + ",\n" for o in out) + "];\n")
