"""Cut a pack's weights.bin into gzip shards at tensor boundaries, record them in manifest.json, and optionally upload.

    python3 run/shard.py out/packs/NAME [--mb 64] [--level 6]
    python3 run/shard.py out/packs/NAME --upload models/unlimited-svg-pack/NAME      # needs CF_ACCOUNT_ID, CF_API_TOKEN

Shards are contiguous slices of weights.bin, cut so that no array (a vector, or the w / s / b array of a matrix record)
is split; an array larger than --mb gets a shard of its own (the routed-expert stacks do: 73 MB per layer at q4,
147 MB at int8). They land in NAME/shards/weights-NNN.bin.gz, and manifest.json gains
  "shards": [{"file", "offset", "bytes", "gzip", "tensors": [leaf names]}]
where a leaf is a vector's name or "<record>.w" / ".s" / ".b" for a matrix record, the names web/pack.js takes.
The shard files carry plain gzip bytes (mtime 0, so a rebuild is byte-identical and the page's cache stays valid);
web/pack.js gunzips them with DecompressionStream and keeps the compressed shard in Cache Storage. Serve them without
Content-Encoding. (pack.js also copes with a host that sends Content-Encoding: gzip, but then the browser inflates
before the cache sees them.)
Running it again replaces the shards. Upload follows paddleocr-vl-pack/run/shard.py (token in a 0600 header file, never
in argv); nothing is uploaded without --upload.
"""
import argparse
import gzip
import io
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

BUCKET = "austegard-media"
PUBLIC = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev"


def leaves(man):
    """[(offset, length, name)] for every array in the manifest, in file order."""
    out = []
    for name, rec in man["tensors"].items():
        if "offset" in rec:
            out.append((rec["offset"], rec["length"], name))
        else:
            for k in ("w", "s", "b"):
                if k in rec:
                    out.append((rec[k]["offset"], rec[k]["length"], f"{name}.{k}"))
    return sorted(out)


def put(path, key, ctype, encoding=None):
    url = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}/r2/buckets/{BUCKET}/objects/{key}"
    with tempfile.NamedTemporaryFile("w", delete=False) as h:
        os.chmod(h.name, 0o600)
        h.write(f"Authorization: Bearer {os.environ['CF_API_TOKEN']}\n")
    try:
        cmd = ["curl", "-sS", "--retry", "3", "-X", "PUT", "-H", f"@{h.name}", "-H", f"Content-Type: {ctype}"]
        if encoding:
            cmd += ["-H", f"Content-Encoding: {encoding}"]
        r = subprocess.run(cmd + ["--data-binary", f"@{path}", url], capture_output=True, text=True, check=False)
    finally:
        os.unlink(h.name)
    if r.returncode != 0 or '"success":true' not in r.stdout.replace(" ", ""):
        sys.exit(f"PUT {key} failed: {r.stdout[:300]} {r.stderr[:300]}")


def cut(man, limit):
    """[(start, end, [leaf names])] partitioning [0, man['bytes']) at array boundaries."""
    ls = leaves(man)
    groups, cur, start, end = [], [], 0, 0
    for off, ln, name in ls:
        if cur and off + ln - start > limit:
            groups.append((start, off, cur))      # the padding before `off` stays with the earlier shard
            cur, start = [], off
        cur.append(name)
        end = off + ln
    groups.append((start, man["bytes"], cur))
    assert end <= man["bytes"]
    return groups


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pack")
    ap.add_argument("--mb", type=int, default=64)
    ap.add_argument("--level", type=int, default=6)
    ap.add_argument("--upload", help="R2 key prefix, e.g. models/unlimited-svg-pack/q4 (off by default)")
    a = ap.parse_args()
    pack = Path(a.pack)
    mpath = pack / "manifest.json"
    man = json.loads(mpath.read_text())
    man.pop("shards", None)
    sdir = pack / "shards"
    sdir.mkdir(exist_ok=True)
    for old in sdir.glob("weights-*.bin.gz"):
        old.unlink()
    shards = []
    with open(pack / "weights.bin", "rb") as f:
        f.seek(0, os.SEEK_END)
        if f.tell() != man["bytes"]:
            sys.exit(f"weights.bin is {f.tell()} bytes, manifest says {man['bytes']}")
        for i, (s, e, names) in enumerate(cut(man, a.mb * 1_000_000)):
            f.seek(s)
            chunk = f.read(e - s)
            if len(chunk) != e - s:
                sys.exit("short read")
            name = f"weights-{i:03d}.bin.gz"
            buf = io.BytesIO()
            with gzip.GzipFile(filename="", mode="wb", fileobj=buf, compresslevel=a.level, mtime=0) as g:
                g.write(chunk)
            (sdir / name).write_bytes(buf.getvalue())
            shards.append({"file": f"shards/{name}", "offset": s, "bytes": e - s, "gzip": buf.tell(), "tensors": names})
            print(f"  {name}: {(e - s) / 1e6:7.1f} MB -> {buf.tell() / 1e6:7.1f} MB, {len(names)} arrays", flush=True)
    man["shards"] = shards
    mpath.write_text(json.dumps(man, separators=(",", ":")))
    raw, gz = sum(s["bytes"] for s in shards), sum(s["gzip"] for s in shards)
    assert raw == man["bytes"]
    print(f"{pack.name}: {len(shards)} shards, {raw / 1e6:.1f} MB raw, {gz / 1e6:.1f} MB gzip, "
          f"largest {max(s['bytes'] for s in shards) / 1e6:.1f} MB", flush=True)
    if a.upload:
        if not os.environ.get("CF_ACCOUNT_ID") or not os.environ.get("CF_API_TOKEN"):
            sys.exit("CF_ACCOUNT_ID / CF_API_TOKEN not set")
        for s in shards:
            put(sdir / Path(s["file"]).name, f"{a.upload}/{s['file']}", "application/octet-stream")
            print("  up", s["file"], flush=True)
        # the page's tokenizer looks for vocab.json beside the pack first (web/usvg.js)
        vocab = Path(__file__).resolve().parent.parent / "out" / "vocab.json"
        if not vocab.exists():
            sys.exit(f"{vocab} missing: run run/vocab.py first, the page cannot detokenize without it")
        put(vocab, f"{a.upload}/vocab.json", "application/json")
        put(mpath, f"{a.upload}/manifest.json", "application/json")
        print(f"{PUBLIC}/{a.upload}/manifest.json")


if __name__ == "__main__":
    main()
