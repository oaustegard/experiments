"""Shared constants. Local frame: x = east, y = north, z = up, metres, EPSG:25832 minus ORIGIN.
The environment variable AREA picks what is built: unset (or "bergen") for the city centre, "flatoy" for Flatøy and Nordhordlandsbrua,
"region" for everything else between them and in Alver municipality (region.py)."""
import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from _lib.paths import spoke
AREA = os.environ.get("AREA") or "bergen"
HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RAW = ROOT / "raw"
WORK = ROOT / "work"
WEB = spoke("oaustegard.github.io") / "fun-and-games" / "bergen"   # the page; EXPERIMENTS_SPOKES_ROOT names the folder that holds that checkout
OUT = WEB / "data"
EPSG = 25832
ORIGIN = (297300.0, 6701100.0)
# boxes are (xmin, ymin, xmax, ymax) in the local frame
CORE = (-1500, -1700, 1700, 1500)      # 3.2 km, 0.25 m surface model
MID = (-3000, -4000, 5000, 3500)       # 1 m surface and terrain models
FAR = (-20000, -20000, 20000, 20000)   # 20 m terrain
OSM_BBOX = (60.352, 5.265, 60.432, 5.415)  # S, W, N, E
DENSE, DENSE_ERR = (-1000, -1250, 800, 1000), .24   # finest ground mesh, and its largest height error in metres
MID_ERR = 3.6                          # the same for the ground outside CORE
SHARP = (60, 180, 620)                 # x, y and radius of the circle with the most detailed roofs
if AREA == "flatoy":
    RAW, WORK, OUT = RAW / AREA, WORK / AREA, OUT / AREA
    CORE = (-3300, 13960, -100, 17160)     # same sizes as above: array shapes are written out in several scripts
    MID = (-5300, 11960, 2700, 19460)
    OSM_BBOX = (60.485, 5.175, 60.586, 5.387)
    DENSE, DENSE_ERR = CORE, .3
    SHARP = (-1700, 15560, 2400)      # the whole of CORE: it has a fifth as many buildings
    APPROACH = (-1760, 13700, -1350, 13960)    # the south end of Nordhordlandsbrua, just outside CORE: finer ground, no treetops
    HILL = (-4060, 16620, -2540, 17560)        # Håøy, the hill in the north-west of the island, half of it outside CORE: finer ground, every tree
    TOP = (-3680, 17040, -3540, 17180)         # its summit, at half a metre
    MARINA = (-3760, 16040, -3300, 16500)      # the large marina on the west side of the sound, also outside CORE
elif AREA == "region":
    RAW, WORK, OUT = RAW / AREA, WORK / AREA, OUT / AREA   # the 2 km cells of region.py
elif AREA != "bergen":
    raise SystemExit(f"unknown AREA {AREA!r}: use bergen, flatoy or region")
for d in (RAW, WORK, OUT):
    d.mkdir(parents=True, exist_ok=True)
UA = "geodata-fetch/1.0"
