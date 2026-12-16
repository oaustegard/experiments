#!/usr/bin/env python3
"""LZMA encoder vectors for test/codec/lzmaenc.test.mjs -> test/codec/lzma-enc-vectors/vectors.json.

200 inputs (0 to 2 MiB) from seeds, by a generator that test/codec/lzmaenc.test.mjs repeats exactly (xorshift32 and integer
arithmetic only), so only the expected outputs are stored: per input and config, the length and sha256 of what CPython's lzma
(system liblzma, recorded in the file) writes for it. Configs are every lzma call the reference makes:
  raw9e       raw LZMA2, preset 9|EXTREME, default dictionary (api._L2, numcol, dedup._FILTERS)
  raw9e_sd    the same with dedup._lz's dictionary max(4096, 2^ceil(log2 n))
  lzp_L_P_B   compact._lzp with (lc, lp, pb) of compact.PROPS and its dictionary min(2^26, max(4096, 2^ceil(log2 n)))
  xz9e        lzma.compress(data, preset=9|PRESET_EXTREME) (fields, xforms, wcol, b64 payloads)
  xz6         lzma.compress(data, preset=6) (the b64 probe, wcol)
Usage: /usr/bin/python3.12 test/codec/gen_lzma_enc.py   (standard library only). The oracle must link liblzma 5.4.5: Ubuntu's
python3.12 links /usr/lib/x86_64-linux-gnu/liblzma.so.5.4.5 (recorded in meta.liblzma_so); /usr/local/bin/python3.13 has
liblzma 5.8.4 built in and is not the oracle.
"""
import hashlib
import json
import lzma
import os
import sys

M = 0xFFFFFFFF
EXT = lzma.PRESET_EXTREME


class Rng:
    def __init__(self, seed):
        x = (seed * 2654435761 + 12345) & M
        self.x = x or 1
        for _ in range(4):
            self.next()

    def next(self):
        x = self.x
        x ^= (x << 13) & M
        x ^= x >> 17
        x ^= (x << 5) & M
        self.x = x
        return x

    def below(self, n):
        return self.next() % n


def gen_log(seed, n):
    r = Rng(seed)
    words = ["".join(chr(97 + r.below(26)) for _ in range(2 + r.below(9))) for _ in range(300)]
    lv = ["INFO", "WARN", "DEBUG", "ERROR"]
    out, tot = [], 0
    while tot < n:
        day, hh, mm, ss = 1 + r.below(28), r.below(24), r.below(60), r.below(60)
        lvl, pid, nw = lv[r.below(4)], r.below(100000), 3 + r.below(8)
        ws = " ".join(words[min(r.below(300), r.below(300))] for _ in range(nw))
        line = f"2026-12-{day:02d}T{hh:02d}:{mm:02d}:{ss:02d}Z [{lvl}] pid={pid} {ws}\n"
        out.append(line)
        tot += len(line)
    return "".join(out).encode("ascii")[:n]


def gen_random(seed, n):
    r = Rng(seed)
    out = bytearray()
    while len(out) < n:
        v = r.next()
        out += bytes((v & 255, (v >> 8) & 255, (v >> 16) & 255, v >> 24))
    return bytes(out[:n])


def gen_rep(seed, n):
    r = Rng(seed)
    blen = 1 + r.below(400)
    blk = bytearray(32 + r.below(95) for _ in range(blen))
    out = bytearray()
    while len(out) < n:
        out += blk
        if r.below(50) == 0:
            blk[r.below(blen)] = 32 + r.below(95)
    return bytes(out[:n])


def gen_zeros(seed, n):
    r = Rng(seed)
    out = bytearray(n)
    if n:
        for _ in range(n // 500 + 1):
            out[r.below(n)] = r.below(256)
    return bytes(out)


KINDS = {"log": gen_log, "random": gen_random, "rep": gen_rep, "zeros": gen_zeros}


def gen_mixed(seed, n):
    r = Rng(seed)
    out = bytearray()
    names = ["log", "random", "rep", "zeros"]
    while len(out) < n:
        k = names[r.below(4)]
        ln = 1 + r.below(max(1, n // 3))
        out += KINDS[k](r.next(), ln)
    return bytes(out[:n])


KINDS["mixed"] = gen_mixed


def gen(kind, seed, n):
    return KINDS[kind](seed, n)


def specs():
    """(kind, seed, size) x 200"""
    out = [("log", 1, 0), ("log", 2, 1), ("random", 3, 1), ("log", 4, 2), ("rep", 5, 3), ("log", 6, 100), ("random", 7, 4095),
           ("log", 8, 4096), ("log", 9, 4097), ("rep", 10, 65535), ("log", 11, 65536), ("log", 12, 65537),
           ("zeros", 13, 1000), ("random", 14, 65536 * 2 + 3), ("mixed", 15, 100000), ("rep", 16, 3000)]
    r = Rng(99)
    kinds = ["log", "log", "log", "random", "rep", "mixed", "zeros"]
    for sz in (2 * 1024 * 1024, 1572864, 1048576, 1048577, 900000, 700000, 600000, 524288, 524289, 400000):
        out.append((kinds[r.below(7)], r.next(), sz))
    while len(out) < 200:
        b = r.below(18)
        out.append((kinds[r.below(7)], r.next(), min(262144, (1 << b) + r.below(1 << b))))
    return out


def sd(n):
    return max(4096, 1 << (n - 1).bit_length()) if n else 4096


def configs(data):
    n = len(data)
    e9 = 9 | EXT
    f = lambda **kw: [dict(id=lzma.FILTER_LZMA2, preset=e9, **kw)]
    raw = lambda fl: lzma.compress(data, format=lzma.FORMAT_RAW, filters=fl)
    out = {"raw9e": raw(f()), "raw9e_sd": raw(f(dict_size=sd(n)))}
    for lc, lp, pb in ((1, 0, 0), (0, 0, 0), (1, 0, 2)):
        out[f"lzp_{lc}_{lp}_{pb}"] = raw(f(dict_size=min(1 << 26, sd(n)), lc=lc, lp=lp, pb=pb))
    out["xz9e"] = lzma.compress(data, preset=e9)
    out["xz6"] = lzma.compress(data, preset=6)
    return out


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    d = os.path.join(here, "lzma-enc-vectors")
    os.makedirs(d, exist_ok=True)
    with open("/proc/self/maps") as fh:
        so = sorted({ln.split()[-1] for ln in fh if "liblzma" in ln})  # empty: liblzma is linked statically
    items = []
    for i, (kind, seed, n) in enumerate(specs()):
        data = gen(kind, seed, n)
        assert len(data) == n, (kind, seed, n, len(data))
        res = {k: [len(v), hashlib.sha256(v).hexdigest()] for k, v in configs(data).items()}
        items.append({"kind": kind, "seed": seed, "size": n, "out": res})
        print(i, kind, n, file=sys.stderr, flush=True)
    meta = {"python": sys.version.split()[0], "liblzma_so": so}
    with open(os.path.join(d, "vectors.json"), "w") as fh:
        json.dump({"meta": meta, "items": items}, fh, separators=(",", ":"))


if __name__ == "__main__":
    main()
