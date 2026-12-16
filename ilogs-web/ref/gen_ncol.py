#!/usr/bin/env python3
"""Test vectors for web/codec/ncol.js (DESIGN-3.md unit F3, row 3c): the zip side of the ncol transform (archive/numcol.py extract).

Runs INSIDE the jail only (it imports the ilogs source). Copy it to the jail dir, chown it to nobody, run it there:

    sh scripts/jail.sh -C /tmp/jail/ilogs -e PYTHONPATH=/tmp/jail/ilogs/.deps:/tmp/jail/ilogs -e ILOGS_HOME=/tmp/jail/ilogs/home \\
        -e ILOGS_DEVICE=cpu -e HF_HUB_OFFLINE=1 -e OMP_NUM_THREADS=2 -- python3 ref_dump/gen_ncol.py [--out ref_dump/ncol_out.json]

then read the output and copy it to test/codec/vectors/ncol.json.

One JSON object {"python", "cases": [...]}. A case is {"name", "texts", "coded": the texts after extract, "pay": hex of the payload
as the compact reader hands it to the restorers (b"\\x00" + raw), or null when the reference leaves the texts alone, "raws": hex of
the five streams before LZMA (op, shape, digits, delta, rank), "zs": hex of the same after raw LZMA2 at preset 9|EXTREME}.
Every case is checked against the reference's own restore before it is written.
"""
import argparse
import json
import lzma
import random
import sys
import types

from ilogs.archive import numcol

REC = []


def _compress(data, **kw):
    REC.append(bytes(data))
    return lzma.compress(data, **kw)


numcol.lzma = types.SimpleNamespace(
    FORMAT_RAW=lzma.FORMAT_RAW, FILTER_LZMA2=lzma.FILTER_LZMA2, PRESET_EXTREME=lzma.PRESET_EXTREME,
    compress=_compress, decompress=lzma.decompress)


def digs(rng, n, first_nonzero=False):
    s = "".join(rng.choice("0123456789") for _ in range(n))
    if first_nonzero and s and s[0] == "0":
        s = rng.choice("123456789") + s[1:]
    return s


def num(rng, ip=3, fr=14, neg=False):
    return ("-" if neg else "") + digs(rng, ip, True) + "." + digs(rng, fr)


def run(name, texts, expect_none=False):
    REC.clear()
    texts = list(texts)
    out, raw = numcol.extract(list(texts))
    if expect_none:
        assert raw == b"" and out == texts, f"{name}: expected no-op"
        return {"name": name, "texts": texts, "coded": out, "pay": None, "raws": [], "zs": []}
    assert raw and out != texts, f"{name}: the reference found nothing"
    assert numcol.restore(out, raw) == texts, f"{name}: reference does not invert"
    assert len(REC) == 5
    zs = [lzma.compress(r, format=lzma.FORMAT_RAW, filters=[{"id": lzma.FILTER_LZMA2, "preset": 9 | lzma.PRESET_EXTREME}]) for r in REC]
    return {"name": name, "texts": texts, "coded": out, "pay": (b"\x00" + raw).hex(),
            "raws": [r.hex() for r in REC], "zs": [z.hex() for z in zs]}


def cases():
    rng = random.Random(20261216)
    cs = []
    def plain(n):
        return [f"t={i} v={num(rng)}\n" for i in range(n)]

    for n, none in ((255, True), (256, False), (257, False)):
        cs.append(run(f"count_{n}", ["".join(plain(n))], none))
    # significant digits: 13 / 14 / 15
    cs.append(run("sig13_all", ["".join(f"a {num(rng, 3, 10)}\n" for _ in range(300))], True))
    cs.append(run("sig14_all", ["".join(f"a {num(rng, 3, 11)}\n" for _ in range(300))]))
    cs.append(run("sig15_all", ["".join(f"a {num(rng, 3, 12)}\n" for _ in range(300))]))
    cs.append(run("sig_lead_zeros_13", ["".join(f"a 0.0{digs(rng, 13, True)}\n" for _ in range(300))], True))
    cs.append(run("sig_lead_zeros_14", ["".join(f"a 0.0{digs(rng, 14, True)}\n" for _ in range(300))]))
    cs.append(run("sig_mixed_255", ["".join(f"a {num(rng, 3, 11)}\n" for _ in range(255)) + "".join(f"b {num(rng, 3, 10)}\n" for _ in range(60))], True))
    cs.append(run("sig_mixed_256", ["".join(f"a {num(rng, 3, 11)}\n" for _ in range(256)) + "".join(f"b {num(rng, 3, 10)}\n" for _ in range(60))]))
    # fraction digits: 5 vs 6
    cs.append(run("frac5", ["".join(f"a {num(rng, 9, 5)}\n" for _ in range(300))], True))
    cs.append(run("frac6", ["".join(f"a {num(rng, 8, 6)}\n" for _ in range(300))]))
    cs.append(run("frac5_and_6_mixed", ["".join(f"a {num(rng, 9, 5)}\nb {num(rng, 8, 6)}\n" for _ in range(300))]))
    # signs, exponents
    cs.append(run("negative", ["".join(f"x {num(rng, neg=rng.random() < 0.5)}\n" for _ in range(300))]))
    cs.append(run("negative_zero_int", ["".join(f"x -0.{digs(rng, 15)}\n" for _ in range(300))]))
    cs.append(run("double_minus_plus", ["".join(f"x --{num(rng)} +{num(rng)} {num(rng)}\n" for _ in range(300))]))
    cs.append(run("exponent_mixed", ["".join(f"x {num(rng)}e-05 {num(rng)}\n" for _ in range(300))]))
    cs.append(run("exponent_only", ["".join(f"x {num(rng)}e-05\n" for _ in range(300))], True))
    # layout
    cs.append(run("mixed_columns", ["".join(f"{i},{num(rng, 2, 15)},{num(rng, 5, 12)}, {num(rng, 1, 16, True)}\n" for i in range(150))]))
    cs.append(run("json_lines", ["".join(f'{{"id": {i}, "x": {num(rng)}, "y": {num(rng, 2, 15, True)}, "s": "{digs(rng, 5)}"}}\n' for i in range(150))]))
    cs.append(run("plain_text", ["".join(f"The measured value was {num(rng)} units, then {num(rng, 1, 16)}. Next.\n" for _ in range(300))]))
    cs.append(run("crlf", ["".join(f"t={i} {num(rng)}\r\n" for i in range(300))]))
    cs.append(run("word_prefix", ["".join(f"x abc{num(rng)} {num(rng)}\n" for _ in range(300))]))
    cs.append(run("word_suffix", ["".join(f"x {num(rng)}kg {num(rng)}\n" for _ in range(300))]))
    cs.append(run("version_ip", ["".join(f"v1.2.{num(rng)} 10.0.0.{num(rng)}.5 {num(rng)}.\n ok {num(rng)}\n" for _ in range(300))]))
    cs.append(run("trailing_dot", ["".join(f"sum is {num(rng)} then {num(rng)}.\n" for _ in range(300))]))
    cs.append(run("dot_before_dot_after", ["".join(f"a.{num(rng)} {num(rng)}.1 {num(rng)}\n" for _ in range(300))]))
    # coding ops
    cs.append(run("deltas", ["".join(f"p 12.{345678901234 + i * 37 + rng.randrange(0, 50)}\n" for i in range(300))]))
    cs.append(run("deltas_wide", ["".join(f"p 1.{rng.randrange(0, 10 ** 15):015d}\n" for _ in range(300))]))
    cs.append(run("repeats", ["".join(f"k {v}\n" for v in [num(rng)] * 300)]))
    vals = [num(rng) for _ in range(12)]
    cs.append(run("recent_values", ["".join(f"c{rng.randrange(7)} {rng.choice(vals)}\n" for _ in range(400))]))
    cs.append(run("shape_changes", ["".join(f"s {num(rng, rng.randrange(1, 6), rng.randrange(8, 17), rng.random() < 0.3)}\n" for _ in range(1500))]))
    cs.append(run("huge_integer", ["".join(f"h {digs(rng, 130, True)}.{digs(rng, 8)}\nh {digs(rng, 140, True)}.{digs(rng, 8)}\n" for _ in range(150))]))
    # keys: context handling
    cs.append(run("many_per_line", ["".join(" ".join(num(rng) for _ in range(70)) + "\n" for _ in range(8))]))
    cs.append(run("long_context", ["".join(f"line {i} with some padding and 12345 digits 67 here {num(rng)}\n" for i in range(300))]))
    cs.append(run("key_digit_runs", ["".join(f"a1b22c333 {i} {num(rng)}\n" for i in range(300))]))
    cs.append(run("nonascii_digit_key", ["".join(f"١٢٣ ٤ {i % 9} {num(rng)}\n" for i in range(300))]))
    cs.append(run("emoji_near_key", ["".join(f"\U0001f600\U0001f600{i % 10}\U0001f680 {num(rng)}\n" for i in range(300))]))
    cs.append(run("unicode_word_before", ["".join(f"é{num(rng)} 一{num(rng)} {num(rng)}\n" for _ in range(300))]))
    cs.append(run("number_at_text_start", ["".join(f"{num(rng)}\n" for _ in range(300))]))
    cs.append(run("no_newline_one_line", [" ".join(num(rng) for _ in range(300))]))
    # placeholders, several texts
    cs.append(run("placeholder_taken", ["\x18 marker\n" + "".join(plain(300))]))
    cs.append(run("placeholder_five_taken", ["\x18\x19\x1a\x1b\x0e\n" + "".join(plain(300))]))
    cs.append(run("placeholder_all_taken", ["\x18\x19\x1a\x1b\x0e\x0b\n" + "".join(plain(300))], True))
    cs.append(run("multi_text", ["".join(plain(100)), "no numbers here\n", "".join(plain(100)), "", "".join(plain(100))]))
    cs.append(run("empty_texts", ["", ""], True))
    return cs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="ref_dump/ncol_out.json")
    a = ap.parse_args()
    cs = cases()
    with open(a.out, "w") as f:
        json.dump({"python": sys.version.split()[0], "cases": cs}, f, ensure_ascii=True, separators=(",", ":"))
    n_none = sum(c["pay"] is None for c in cs)
    print(f"{len(cs)} cases ({n_none} no-op) -> {a.out}")
    for c in cs:
        print(f"{c['name']:26s} texts={sum(map(len, c['texts'])):7d} pay={0 if c['pay'] is None else len(c['pay']) // 2:6d}")


if __name__ == "__main__":
    main()
