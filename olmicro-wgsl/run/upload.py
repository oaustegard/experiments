"""Split out/olmicro-gq4+head_gq4+embed_int8.bin into 32 MB parts and upload them to R2 (austegard-media, public, CORS for
austegard.com) under olmicro/gq4-v1/, using the hub's embstore helper. Records the part URLs in web/manifest.json.

  python3 olmicro-wgsl/run/upload.py --src out/sft-olmicro-gq4+head_gq4+embed_int8.bin --prefix olmicro/sft-gq4-v1 \
      --manifest web/manifest-sft.json --part-name olmicro-sft-gq4.bin       # the SFT (Chat) pack
"""
import argparse
import hashlib
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, "/home/user/claude-workspace/scripts")
import embstore  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
ap = argparse.ArgumentParser()
ap.add_argument("--src", default="out/olmicro-gq4+head_gq4+embed_int8.bin")
ap.add_argument("--prefix", default="olmicro/gq4-v1")
ap.add_argument("--manifest", default="web/manifest.json")
ap.add_argument("--part-name", default="olmicro-gq4.bin")
a = ap.parse_args()
SRC = ROOT / a.src
PREFIX = a.prefix
PART = 32 << 20
man_p = ROOT / a.manifest
man = json.loads(man_p.read_text())
parts = []
with open(SRC, "rb") as f:
    i = 0
    while True:
        data = f.read(PART)
        if not data:
            break
        key = f"{PREFIX}/{a.part_name}.{i:03d}"
        if embstore._remote_size(key) != len(data):
            with tempfile.NamedTemporaryFile(delete=False) as t:
                t.write(data)
            embstore._put(key, Path(t.name), "application/octet-stream")
            Path(t.name).unlink()
        parts.append({"url": f"{embstore.PUBLIC}/{key}", "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
        print(key, len(data), flush=True)
        i += 1
man["parts"] = parts
man_p.write_text(json.dumps(man, separators=(",", ":")))
print(len(parts), "parts")
