#!/usr/bin/env python3
"""Write LZMA2 / xz test vectors into test/codec/lzma2-vectors/ (gitignored)."""
import json, lzma, os, random

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, "lzma2-vectors")
os.makedirs(out, exist_ok=True)
rnd = random.Random(7)
words = [bytes(rnd.choices(b"abcdefghijklmnopqrstuvwxyz0123456789", k=rnd.randint(2, 9))) for _ in range(300)]
def text(n):
    b = bytearray()
    while len(b) < n:
        b += rnd.choice(words) + rnd.choice([b" ", b"\n", b", "])
    return bytes(b[:n])
inputs = {
    "empty": b"",
    "one": b"x",
    "text40k": text(40000),
    "text3m": text(3 * 1024 * 1024 + 123),
    "random100k": rnd.randbytes(100000),
    "mixed": text(200000) + rnd.randbytes(70000) + text(200000),
    "zeros2m": bytes(2 * 1024 * 1024 + 5),
}
cases = []
def add(name, data, raw):
    open(os.path.join(out, name + ".bin"), "wb").write(raw)
    open(os.path.join(out, name + ".out"), "wb").write(data)
    cases.append(name)
for iname, data in inputs.items():
    for preset in (0, 1, 6, 9):
        if len(data) > 1_000_000 and preset in (1, 9): continue
        f = [{"id": lzma.FILTER_LZMA2, "preset": preset}]
        add(f"raw_{iname}_p{preset}", data, lzma.compress(data, format=lzma.FORMAT_RAW, filters=f))
    for lc, lp, pb in [(1, 0, 0), (0, 0, 0), (1, 0, 2), (3, 0, 2), (0, 2, 2), (2, 2, 0), (4, 0, 4)]:
        if len(data) > 1_000_000 and (lc, lp, pb) != (1, 0, 2): continue
        f = [{"id": lzma.FILTER_LZMA2, "preset": 6, "lc": lc, "lp": lp, "pb": pb}]
        add(f"raw_{iname}_lc{lc}lp{lp}pb{pb}", data, lzma.compress(data, format=lzma.FORMAT_RAW, filters=f))
    for check in (lzma.CHECK_NONE, lzma.CHECK_CRC32, lzma.CHECK_CRC64, lzma.CHECK_SHA256):
        add(f"xz_{iname}_c{check}", data, lzma.compress(data, format=lzma.FORMAT_XZ, check=check, preset=3))
# multi-block xz: concatenate blocks made by hand is not in stdlib; use block-size-less approach
# via a concatenated multi-stream xz is a different thing, so build blocks with the raw encoder.
import struct, zlib
def vli(n):
    o = bytearray()
    while n >= 128: o.append(n & 127 | 128); n >>= 7
    o.append(n); return bytes(o)
def multiblock(chunks):
    sh = b"\xfd7zXZ\x00" + b"\x00\x01"
    sh += struct.pack("<I", zlib.crc32(b"\x00\x01"))
    body = b""; recs = []
    for c in chunks:
        raw = lzma.compress(c, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2, "preset": 2}])
        hdr = b"\x02\x00\x21\x01\x16"  # size byte, flags(1 filter), id 0x21, props size 1, dict byte
        hdr = bytes([0]) + hdr[1:]
        hdr = bytes([ (len(hdr) + 4) // 4 - 1 ]) + hdr[1:]
        hdr += b"\x00" * (-(len(hdr) + 4) % 4)
        hdr = bytes([(len(hdr) + 4) // 4 - 1]) + hdr[1:]
        hdr += struct.pack("<I", zlib.crc32(hdr))
        blk = hdr + raw; blk += b"\x00" * (-len(blk) % 4)
        unpadded = len(hdr) + len(raw)
        blk += struct.pack("<I", zlib.crc32(c))
        unpadded += 4
        recs.append((unpadded, len(c))); body += blk
    idx = b"\x00" + vli(len(recs)) + b"".join(vli(u) + vli(n) for u, n in recs)
    idx += b"\x00" * (-(len(idx) + 4) % 4); idx += struct.pack("<I", zlib.crc32(idx))
    ft = struct.pack("<I", len(idx) // 4 - 1) + b"\x00\x01"
    ft = struct.pack("<I", zlib.crc32(ft)) + ft + b"YZ"
    return sh + body + idx + ft
parts = [inputs["text40k"], inputs["random100k"], b"", inputs["mixed"][:90000]]
mb = multiblock(parts)
assert lzma.decompress(mb) == b"".join(parts)
add("xz_multiblock", b"".join(parts), mb)
json.dump(cases, open(os.path.join(out, "index.json"), "w"))
print(f"wrote {len(cases)} vectors to {out}")
