"""Shared constants. Local frame: x = east, y = north, z = up, metres: a UTM zone (area.EPSG) minus ORIGIN, heights above NAVD88.

The same steps build more than one place. AREA in the environment names the folder of the place, "moco" (Montgomery County and Washington) when it is not set;
<folder>/pipeline/area.py holds everything that belongs to that place alone: its frame, its outline, its surveys and where its files go."""
import importlib.util, os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from _lib.paths import spoke
AREA = os.environ.get("AREA", "moco")
ROOT = Path(__file__).resolve().parents[2] / AREA
_s = importlib.util.spec_from_file_location("area", ROOT / "pipeline" / "area.py"); area = importlib.util.module_from_spec(_s); _s.loader.exec_module(area); sys.modules["area"] = area
RAW, WORK = ROOT / "raw", ROOT / "work"
WEB = spoke("oaustegard.github.io") / area.WEB   # the page; EXPERIMENTS_SPOKES_ROOT names the folder that holds that checkout
OUT = WEB / "data"         # the small files the page loads from its own site
PACK = WORK / "pack"       # the packed blocks; publish.py puts them in the public bucket
BUCKET, STORE = "austegard-media", area.STORE
PUBLIC = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/"
EPSG, ORIGIN = area.EPSG, area.ORIGIN
C = 1000                    # side of a block in metres
UA = "geodata-fetch/1.0"
for k in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"): os.environ.pop(k, None)     # every bucket used here is public
for d in (RAW, WORK, PACK): d.mkdir(parents=True, exist_ok=True)
