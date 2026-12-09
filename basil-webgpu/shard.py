"""Re-split an ONNX model's single external-data file into shards of at most --max-mb.

Cloudflare's R2 object API refuses one 703 MB PUT (413), and smaller files also
download and cache in parts. Each initializer stays whole in one shard; the
graph is rewritten so every tensor points at its shard and offset, and
shards.json lists the shard names and sizes for the page to fetch.

    python3 shard.py SRC.onnx OUT_DIR [--max-mb 90]
"""
import argparse, json, os
from pathlib import Path

import onnx
from onnx.external_data_helper import uses_external_data

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("out")
ap.add_argument("--max-mb", type=float, default=90)
a = ap.parse_args()

src = Path(a.src)
out = Path(a.out)
out.mkdir(parents=True, exist_ok=True)
limit = int(a.max_mb * 1024 * 1024)
model = onnx.load(str(src), load_external_data=False)
stem = src.stem

def ext(t):
    return {e.key: e.value for e in t.external_data}

tensors = [t for t in model.graph.initializer if uses_external_data(t)]
handles = {}
shards, cur, size = [], None, 0
for t in tensors:
    info = ext(t)
    loc = info["location"]
    off = int(info.get("offset", 0))
    n = int(info["length"])
    if loc not in handles:
        handles[loc] = open(src.parent / loc, "rb")
    f = handles[loc]
    f.seek(off)
    buf = f.read(n)
    if cur is None or (size + n > limit and size > 0):
        name = f"{stem}.w{len(shards):02d}.bin"
        cur = open(out / name, "wb")
        shards.append({"name": name, "bytes": 0})
        size = 0
    pad = (-size) % 64  # keep tensors 64-byte aligned
    cur.write(b"\0" * pad)
    size += pad
    new_off = size
    cur.write(buf)
    size += n
    shards[-1]["bytes"] = size
    del t.external_data[:]
    for k, v in (("location", shards[-1]["name"]), ("offset", str(new_off)), ("length", str(n))):
        e = t.external_data.add()
        e.key, e.value = k, v

onnx.save(model, str(out / f"{stem}.onnx"))
(out / "shards.json").write_text(json.dumps({"onnx": f"{stem}.onnx", "shards": shards}, indent=1))
total = sum(s["bytes"] for s in shards)
print(f"{len(shards)} shards, {total/2**20:.1f} MiB, largest {max(s['bytes'] for s in shards)/2**20:.1f} MiB")
