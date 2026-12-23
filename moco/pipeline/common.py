"""Shared constants. Local frame: x = east, y = north, z = up, metres: UTM zone 18N (EPSG:26918) minus ORIGIN, heights above NAVD88."""
import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from _lib.paths import spoke
ROOT = Path(__file__).resolve().parents[1]
RAW, WORK = ROOT / "raw", ROOT / "work"
WEB = spoke("oaustegard.github.io") / "fun-and-games" / "moco"   # the page; EXPERIMENTS_SPOKES_ROOT names the folder that holds that checkout
OUT = WEB / "data"         # the small files the page loads from its own site
PACK = WORK / "pack"       # the packed blocks; publish.py puts them in the public bucket
BUCKET, STORE = "austegard-media", "maps/moco"
PUBLIC = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/"
EPSG = 26918
ORIGIN = (305000.0, 4325000.0)
C = 1000                    # side of a block in metres
UA = "geodata-fetch/1.0"
for k in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"): os.environ.pop(k, None)     # every bucket used here is public
for d in (RAW, WORK, PACK): d.mkdir(parents=True, exist_ok=True)
