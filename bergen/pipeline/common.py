"""Shared constants. Local frame: x = east, y = north, z = up, metres, EPSG:25832 minus ORIGIN."""
from pathlib import Path
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RAW = ROOT / "raw"
WORK = ROOT / "work"
OUT = ROOT / "web" / "data"
for d in (RAW, WORK, OUT):
    d.mkdir(parents=True, exist_ok=True)
EPSG = 25832
ORIGIN = (297300.0, 6701100.0)
# boxes are (xmin, ymin, xmax, ymax) in the local frame
CORE = (-1500, -1700, 1700, 1500)      # 3.2 km, 0.25 m surface model
MID = (-3000, -4000, 5000, 3500)       # 1 m surface and terrain models
FAR = (-20000, -20000, 20000, 20000)   # 20 m terrain
OSM_BBOX = (60.352, 5.265, 60.432, 5.415)  # S, W, N, E
UA = "geodata-fetch/1.0"
