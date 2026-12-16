"""Test vectors for web/codec/xforms.js (DESIGN-2.md unit U6, part b): the restorers of the transform kinds lnum2, ncol and b64.

Runs INSIDE the jail only (it imports the ilogs source). Copy it to the jail dir, chown it to nobody, run it there:

    sh scripts/jail.sh -C /tmp/jail/ilogs -e PYTHONPATH=/tmp/jail/ilogs/.deps:/tmp/jail/ilogs -e ILOGS_HOME=/tmp/jail/ilogs/home \\
        -e ILOGS_DEVICE=cpu -e HF_HUB_OFFLINE=1 -e OMP_NUM_THREADS=1 -- python3 ref_dump/gen_xforms.py [--out ref_dump/xforms_out]

then read the output and copy xforms_{lnum2,ncol,b64}.json to test/codec/vectors/.

Per kind one JSON file: {"kind", "python", "unidata", "cases": [...]}; ncol also holds "nd", the [lo, hi] ranges of every code point
the reference's re.compile(r"\\d") matches (the key of an ncol column folds digit runs with it).
A case is {"name", "texts": original texts, "coded": the texts the transform leaves, "pay": hex of the payload as the compact
reader hands it to the restorers (b"\\x00" + raw), "xz"?: hex of the version-2 form (xz stream of raw)}. ncol cases add "ops",
the counts of the five op bytes (0 repeat, 1 literal with the key's shape, 2 new shape, 3 delta, 4 recent value).

Every case is checked here against the reference's own restore (both payload forms) before it is written.
"""
import argparse
import base64
import contextlib
import json
import lzma
import os
import random
import re
import sys
import unicodedata

from ilogs.archive import numcol as gb_numcol
from ilogs.archive import xforms as X

ARROW = "→"
XZ_PRESET = 9 | lzma.PRESET_EXTREME


def case(kind, name, texts, extractor=None, xz=False, **extra):
    """one vector: run the reference transform on texts, check the reference inverts it from both payload forms."""
    texts = list(texts)
    out, raw = (extractor or X._X[kind][0])(list(texts))
    assert raw and out != texts, f"{kind}/{name}: the transform found nothing"
    pay = b"\x00" + raw
    assert X.restore(kind, out, pay) == texts, f"{kind}/{name}: reference does not invert (compact payload)"
    c = {"name": name, "texts": texts, "coded": out, "pay": pay.hex()}
    if xz:
        px = lzma.compress(raw, preset=XZ_PRESET)
        assert X.restore(kind, out, px) == texts, f"{kind}/{name}: reference does not invert (xz payload)"
        c["xz"] = px.hex()
    c.update(extra)
    return c


# ---------------------------------------------------------------------------------------------------------------- lnum2

BODIES = ["", "def f(x):", "    return x", "import os", "# コメント", "emoji \U0001f600 done", "a\tb",
          ARROW + " arrow", "12 starts with digits", "-1 dash", ":colon", "}", "x = {'k': 1}", "tail  ", "日本語"]


def listing(rng, start, count, width, sep):
    """numbered lines; sep ':' is the grep -n class: each line picks ':' or '-' at random."""
    out = []
    for q in range(count):
        s = rng.choice(":-") if sep == ":" else sep
        out.append(f"{start + q:>{width}}{s}{rng.choice(BODIES)}")
    return out


def joined(*parts):
    return "\n".join(x for p in parts for x in p)


def lnum2_cases():
    rng = random.Random(11)
    cases = [
        case("lnum2", "arrow_read_w6", [joined(["Reading file", ""], listing(rng, 1, 40, 6, ARROW), ["end"])], xz=True),
        case("lnum2", "tab_cat_n", [joined(listing(rng, 1, 12, 6, "\t"), ["---"], listing(rng, 98, 8, 0, "\t"))]),
        case("lnum2", "grep_mixed", [joined(listing(rng, 5, 30, 0, ":"), ["--"], listing(rng, 100, 10, 5, ":"),
                                      listing(rng, 7, 4, 3, "-"))]),
        case("lnum2", "multi_texts", [
            joined(["head"], listing(rng, 1, 5, 4, ARROW), ["gap", "gap"], listing(rng, 12, 6, 0, "\t"), ["tail"]),
            "plain text\nwith no listing\n  1→x\n  2→y\nonly two",  # a 2-line run stays in the text
            joined(listing(rng, 30, 7, 8, ":"), ["x"], listing(rng, 1, 4, 4, ARROW)),  # new format (8, grep), reused (4, arrow)
            "",
            joined(listing(rng, 1, 9, 2, "\t")),  # the run is the whole text
        ]),
        case("lnum2", "large_numbers", [joined(["a"], listing(rng, 2_000_000, 5, 9, ":"), ["b"], listing(rng, 999_999_990, 14, 0, "\t"),
                                         ["c"], listing(rng, 123_456_789, 4, 12, ARROW))]),
        case("lnum2", "long_runs", [joined(listing(rng, 1, 300, 5, ARROW), ["x"] * 200, listing(rng, 17, 3, 0, "\t"),
                                      ["x"] * 130, listing(rng, 1, 3, 7, ":"))]),
        case("lnum2", "leading_zero_skipped", [joined(["007→x", "008→y", "009→z", "010→w"], listing(rng, 3, 4, 3, "\t"))]),
    ]
    docs = []
    for _ in range(7):
        lines = []
        for _ in range(rng.randrange(1, 6)):
            if rng.random() < 0.6:
                lines += listing(rng, rng.choice([1, 9, 99, 1000, rng.randrange(1, 10**9 - 400)]), rng.choice([2, 3, 3, 4, 9, 30]),
                                 rng.choice([0, 0, 3, 6]), rng.choice([ARROW, "\t", ":"]))
            else:
                lines += [rng.choice(BODIES) for _ in range(rng.randrange(0, 5))]
        docs.append("\n".join(lines))
    cases.append(case("lnum2", "random_documents", docs))
    return cases


def lnum2_edge_cases():
    """zip-side edge cases for web/codec/xformsenc.js: {name, texts, coded, pay}; pay is None when the transform finds nothing
    (the kind is then omitted from the side blob, xforms.py:558-563). Changed cases are checked against the reference restore."""
    A = ARROW
    docs = {
        "two_lines_arrow": ["1" + A + "a\n2" + A + "b"],
        "three_lines_arrow": ["1" + A + "a\n2" + A + "b\n3" + A + "c"],
        "two_then_text": ["x\n5\ta\n6\tb\ny"],
        "three_tab": ["5\ta\n6\tb\n7\tc"],
        "three_colon": ["5:a\n6:b\n7:c"],
        "three_dash": ["5-a\n6-b\n7-c"],
        "colon_dash_mixed": ["5:a\n6-b\n7-c\n8:d\n9:e"],
        "arrow_then_tab_breaks": ["1" + A + "a\n2" + A + "b\n3\tc\n4\td\n5\te"],
        "tab_then_colon_breaks": ["1\ta\n2\tb\n3\tc\n4:d\n5:e\n6:f"],
        "arrow_then_colon_breaks": ["1" + A + "a\n2" + A + "b\n3:c\n4:d"],
        "run_at_start_and_end": ["1:a\n2:b\n3:c\nmid\n7\ta\n8\tb\n9\tc"],
        "trailing_newline": ["1" + A + "a\n2" + A + "b\n3" + A + "c\n"],
        "leading_newline": ["\n1" + A + "a\n2" + A + "b\n3" + A + "c"],
        "crlf": ["1" + A + "a\r\n2" + A + "b\r\n3" + A + "c\r\n"],
        "crlf_colon": ["1:a\r\n2:b\r\n3:c\r\n4:d"],
        "cr_only": ["1:a\r2:b\r3:c"],
        "arabic_digits": ["\u0661" + A + "a\n\u0662" + A + "b\n\u0663" + A + "c"],
        "fullwidth_digits": ["\uff11:a\n\uff12:b\n\uff13:c"],
        "ascii_then_arabic": ["1" + A + "a\n2" + A + "b\n\u0663" + A + "c\n4" + A + "d"],
        "ascii_run_arabic_text": ["1:\u0661\n2:\u0662\n3:\u0663"],
        "nd_after_number": ["1\u0661:a\n2\u0662:b\n3\u0663:c"],
        "leading_zero_two_digits": ["01:a\n02:b\n03:c"],
        "double_zero": ["00:a\n01:b\n02:c"],
        "zero_start": ["0:a\n1:b\n2:c\n3:d"],
        "ten_digits": ["1234567890:a\n1234567891:b\n1234567892:c"],
        "nine_digits_cross_1e9": ["999999998:a\n999999999:b\n1000000000:c\n1000000001:d"],
        "padded_width3": ["  9" + A + "a\n 10" + A + "b\n 11" + A + "c\n 12" + A + "d"],
        "padded_overflow": [" 98:a\n 99:b\n100:c\n101:d"],
        "padded_not_canonical": ["  1:a\n 2:b\n  3:c"],
        "next_number_longer_prefix": ["1:a\n2:b\n22:c\n3:d"],
        "line_is_only_number_and_sep": ["1:\n2:\n3:\n4:"],
        "number_without_sep_ends": ["1:a\n2:b\n3"],
        "number_then_digit": ["1:a\n2:b\n33:c"],
        "empty_lines": ["", "\n", "\n\n\n"],
        "formats_shared_across_texts": [
            "1:a\n2:b\n3:c", "  1" + A + "a\n  2" + A + "b\n  3" + A + "c", "x", "10:q\n11-r\n12:s\n13:t", "7\ta\n8\tb\n9\tc"],
        "two_runs_same_format_gap": ["1:a\n2:b\n3:c\nz\nz\n1:a\n2:b\n3:c"],
        "adjacent_runs": ["1:a\n2:b\n3:c\n1:a\n2:b\n3:c"],
        "astral_body": ["1:\U0001f600\n2:\U0001f600x\n3:\U0001f600"],
        "run_inside_json_like": ["{\n1:a\n2:b\n3:c\n}"],
        "tab_in_body_only": ["a\n1\tb\n2 c\n3\td"],
    }
    cases = []
    for name, texts in docs.items():
        out, raw = X._X["lnum2"][0](list(texts))
        if out == list(texts):
            cases.append({"name": name, "texts": texts, "coded": out, "pay": None})
            continue
        pay = b"\x00" + raw
        assert X.restore("lnum2", out, pay) == list(texts), f"lnum2/{name}: reference does not invert"
        cases.append({"name": name, "texts": texts, "coded": out, "pay": pay.hex()})
    assert any(c["pay"] is None for c in cases) and any(c["pay"] for c in cases)
    return cases


# ------------------------------------------------------------------------------------------------------------------ ncol


def rdig(rng, n):
    return "".join(rng.choice("0123456789") for _ in range(n))


def mknum(rng, il, fl, neg=False):
    """a random decimal literal with il integer and fl fraction digits (no leading zero unless il == 1 and a zero is drawn)."""
    d = str(rng.randrange(1, 10)) + rdig(rng, il + fl - 1)
    if il == 1 and fl >= 15 and rng.random() < 0.2:
        d = "0" + d[:-1]
    return ("-" if neg else "") + d[:il] + "." + d[il:]


def walk_fmt(neg, il, fl, v):
    d = str(v).zfill(il + fl)
    assert len(d) == il + fl, (il, fl, v)
    return ("-" if neg else "") + d[:il] + "." + d[il:]


def op_counts(raw):
    """counts of op bytes 0..4 in an ncol payload (numcol.py:191-204)."""
    L, p = gb_numcol._ruv(raw, 0)
    p += L
    _, p = gb_numcol._ruv(raw, p)
    L, p = gb_numcol._ruv(raw, p)
    ops = gb_numcol._unraw(raw[p:p + L])
    return [ops.count(bytes([i])) for i in range(5)]


@contextlib.contextmanager
def min_count(n):
    old = gb_numcol.MIN_COUNT
    gb_numcol.MIN_COUNT = n
    try:
        yield
    finally:
        gb_numcol.MIN_COUNT = old


def ncol_case(name, texts, min_n=None, min_sig=None, **kw):
    def extractor(t):
        return gb_numcol.extract(t, min_sig=min_sig)

    with min_count(min_n if min_n is not None else gb_numcol.MIN_COUNT):
        c = case("ncol", name, texts, extractor=extractor, **kw)
    c["ops"] = op_counts(bytes.fromhex(c["pay"])[1:])
    return c


def ncol_columns(rng):
    """three columns per row: a walk (deltas), a column that often repeats, and one that copies recent values of the first."""
    rows, v, prev1, hist = [], rng.randrange(10**15, 10**16), None, []
    for i in range(90):
        v = min(max(v + rng.randrange(-500, 501), 10**15), 10**16 - 1)
        a = walk_fmt(0, 2, 14, v)
        if prev1 is not None and rng.random() < 0.4:
            b = prev1
        else:
            il, fl = rng.choice([(1, 16), (3, 13), (2, 14), (1, 15)])
            b = mknum(rng, il, fl, neg=rng.random() < 0.35)
        prev1 = b
        c = rng.choice(hist) if hist and rng.random() < 0.35 else mknum(rng, rng.choice([2, 3, 4]), 14)
        hist = (hist + [a])[-6:]
        rows.append(f"row {i} cpu {a} | mem {b} | io {c}")
    return ["\n".join(rows) + "\n"]


def ncol_walks(rng):
    """four series of one `name value` per line: positive walks of two step sizes, a walk that crosses zero, a 9-digit-wide one."""
    state = {"p": rng.randrange(10**16, 10**17), "q": rng.randrange(10**16, 10**17), "z": rng.randrange(-10**15, 10**15),
             "w": rng.randrange(10**18, 10**19)}
    out = []
    for _ in range(80):
        state["p"] = max(10**16, state["p"] + rng.randrange(-300, 301))
        state["q"] = max(10**16, state["q"] + rng.randrange(-(2**40), 2**40))
        state["z"] += rng.randrange(-(2**39), 2**39)
        state["w"] = max(10**18, state["w"] + rng.randrange(-(2**44), 2**44))
        z = state["z"]
        out.append(f"p {walk_fmt(0, 2, 15, state['p'])}")
        out.append(f"q {walk_fmt(0, 2, 15, state['q'])}")
        out.append(f"z {walk_fmt(int(z < 0), 1, 15, abs(z) + 10**14)}")
        out.append(f"w {walk_fmt(0, 9, 10, state['w'])}")
    return ["\n".join(out)]


def ncol_edges(rng):
    """shapes and values at the limits: 126..200 integer digits (the shape byte saturates at 127), a column of 40-digit numbers
    with deltas up to 2^100 (BigInt varints), leading zeros, a sign change, exact repeats."""
    lines = []
    for il in (126, 127, 128, 130, 200):
        lines.append(f"big {il}: {mknum(rng, il, 8)}")
    lines.append(f"neg: -{rng.randrange(1, 10)}{rdig(rng, 130)}.{rdig(rng, 9)}")
    lines.append(f"neg: -{rng.randrange(1, 10)}{rdig(rng, 150)}.{rdig(rng, 9)}")
    v = rng.randrange(10**39, 10**40 // 2)
    for k in (3, 20, 40, 52, 53, 54, 70, 99, 100):
        v += rng.randrange(1, 2**k)
        lines.append(f"wide {walk_fmt(0, 20, 20, v)}")
        lines.append(f"wide {walk_fmt(0, 20, 20, v)}")  # op 0
    for fl in (15, 16, 19):
        lines.append(f"lz {'0.0' + rdig(rng, fl - 1)}")
        lines.append(f"lz {'0.0' + rdig(rng, fl - 1)}")
    lines.append("mix 0.01234567890123456")
    lines.append("mix -0.01234567890123456")
    lines.append("mix 0.01234567890123457")
    lines.append("mix -0.01234567890123457")
    lines.append("mix -0.01234567890123458")
    lines.append("mix -0.01234567890123400")
    lines.append("mix 0.01234567890123456")  # op 4: seen before, in another shape of the same key
    lines.append("tail 1234.5678901234567")
    return ["\n".join(lines) + "\n"]


# first code point of every ASCII / Unicode run of ten consecutive Nd digits used in the key contexts (BMP, then astral)
DIGIT_BASES = [0x30, 0x660, 0x6F0, 0x966, 0x9E6, 0xFF10, 0x1040, 0x17E0, 0x1810, 0xA9D0, 0x104A0, 0x11066, 0x1D7CE, 0x1D7D8, 0x1E950,
               0x1FBF0, 0x16A60, 0x11D50]
NOT_ND = [chr(c) for c in (0xB2, 0x2462, 0xBF0, 0x2167, 0xBD, 0x3021)]  # No and Nl: numerals that \d does not match
NOISE = (list("0123456789") * 3 + [chr(b + d) for b in DIGIT_BASES for d in (0, 9)] + NOT_ND
         + list("abcXYZ_e") + ["é", "中", "\U0001f600", "\U0001f680"] + list(" :=,|()[]#*/") + ["\t"])


def drun(rng, n):
    """n Nd digits of random scripts (a run mixing scripts is still one digit run to \\d)."""
    return "".join(chr(rng.choice(DIGIT_BASES) + rng.randrange(10)) for _ in range(n))


def noise(rng, lo, hi):
    return "".join(rng.choice(NOISE) for _ in range(rng.randrange(lo, hi)))


def ncol_key_families(rng):
    """(name, builder() -> left context) of the key families. The key is the last 12 code points of the line, digit runs folded to
    '#', last 6 kept, plus the column counter, so: fold families differ only in their digit runs (script and length), lookalike
    families put numerals \\d does not match where the folds are, boundary families put one letter X at the 12th code point from
    the end after a run of digits (it counts; code point 13 and beyond do not), astral digits counting once."""
    fams = []
    for tpl in ["ab{D}cd ", "x{D}{D} :", "{D}-{D} =", "t{D}.{D}s ", "{D} ({D}) ", "k{D}{D}{D} "]:
        fams.append((f"fold {tpl!r}", lambda tpl=tpl: noise(rng, 0, 5) + re.sub(r"\{D\}", lambda _: drun(rng, rng.randrange(1, 6)), tpl)))
    for tpl, nn in [("ab{N}cd ", NOT_ND[0]), ("ab{N}cd ", NOT_ND[1] + NOT_ND[0]), ("v{N}|", NOT_ND[2]), ("v{N}|", NOT_ND[3] + NOT_ND[4]),
                    ("{N}.{N} =", NOT_ND[5]), ("{N}.{N} =", NOT_ND[4] + NOT_ND[0])]:
        fams.append((f"lookalike {tpl!r} {nn!r}", lambda tpl=tpl, nn=nn: noise(rng, 0, 5) + tpl.replace("{N}", nn)))
    for x in "pqr":
        for t in ["=", "ab "]:
            n = 11 - len(t)  # X is the 12th code point from the end
            fams.append((f"boundary {x!r} {t!r}", lambda x=x, t=t, n=n: noise(rng, 1, 4) + x + drun(rng, n) + t))
    return fams


def ncol_keys(rng):
    """one number per line, each after the left context of a random key family, so keys recur; per family the value is repeated,
    walked, drawn fresh in its shape, or taken from another family (ops 0, 3, 1, 4)."""
    fams = ncol_key_families(rng)
    last, recent, out = {}, [], []
    for _ in range(200):
        f = rng.randrange(len(fams))
        cx = fams[f][1]()
        pl = last.get(f)
        r = rng.random()
        if pl is not None and r < 0.25:
            n = walk_fmt(*pl)
        elif pl is not None and r < 0.6:
            neg, il, fl, v = pl
            v2 = v + rng.randrange(-1000, 1001)
            n = walk_fmt(neg, il, fl, v2) if 0 <= v2 < 10 ** (il + fl) and len(str(v2).lstrip("0")) >= 14 else mknum(rng, il, fl, neg)
        elif recent and r < 0.8:
            n = rng.choice(recent)
        else:
            n = mknum(rng, 2, 15, neg=pl is not None and pl[0] == 1)
        m = re.fullmatch(r"(-?)(\d+)\.(\d+)", n)
        last[f] = (len(m.group(1)), len(m.group(2)), len(m.group(3)), int(m.group(2) + m.group(3)))
        recent = (recent + [n])[-8:]
        out.append(cx + n + "\n")
    return ["".join(out)]


def ncol_multi(rng):
    """several texts sharing one coder state: numbers at the start of a text and right after a newline, a line of 70 numbers
    (the key's counter saturates at 63), refused numbers (exponent, short, version, IP, word-adjacent) next to taken ones."""
    n1 = mknum(rng, 2, 15)
    t0 = [
        "",
        "no numbers in this text\n",
        f"{n1}\n{n1} {mknum(rng, 1, 16)}\nx {n1}",
        "e " + " ".join(f"{mknum(rng, 1, 16)}" for _ in range(70)) + "\nafter " + mknum(rng, 3, 14) + " end",
        (f"1.2345678901234567e-05 3.14159 1.2.3.456789012345 10.0.0.1234567890123456 abc{mknum(rng, 2, 14)} "
         f"x-{mknum(rng, 2, 14)} +{mknum(rng, 2, 14)} {mknum(rng, 2, 14)}x {mknum(rng, 2, 14)}. taken {mknum(rng, 2, 14)}"),
        f"日本語 {n1} \U0001f600\U0001f600 {mknum(rng, 2, 14, neg=True)}",
    ]
    return t0


def ncol_min_sig(rng):
    """min_sig = 10: numbers of 10..13 significant digits are taken, shorter ones stay (the header records min_sig)."""
    lines = []
    for i in range(40):
        sig = rng.choice([8, 9, 10, 11, 12, 13])
        lines.append(f"m{i % 3} {mknum(rng, 2, sig - 2)} s {mknum(rng, 1, 7)}")
    return ["\n".join(lines)]


def nd_ranges():
    """[lo, hi] runs of every code point matched by re.compile(r"\\d") in this Python."""
    rx = re.compile(r"\d")
    out, lo = [], None
    for c in range(0x110000):
        hit = rx.fullmatch(chr(c)) is not None
        if hit and lo is None:
            lo = c
        elif not hit and lo is not None:
            out.append([lo, c - 1])
            lo = None
    if lo is not None:
        out.append([lo, 0x10FFFF])
    return out


def ncol_cases():
    rng = random.Random(22)
    cases = [
        ncol_case("columns_default_threshold", ncol_columns(rng), xz=True),
        ncol_case("walks", ncol_walks(rng)),
        ncol_case("edges", ncol_edges(rng), min_n=1),
        ncol_case("unicode_digit_keys", ncol_keys(rng), min_n=1),
        ncol_case("multi_texts_and_refusals", ncol_multi(rng), min_n=1),
        ncol_case("min_sig_10", ncol_min_sig(rng), min_n=1, min_sig=10),
    ]
    tot = [sum(c["ops"][i] for c in cases) for i in range(5)]
    assert all(tot), f"every op byte must occur: {tot}"
    return cases, tot


# ------------------------------------------------------------------------------------------------------------------ b64


def b64_cases():
    rng = random.Random(33)

    def blob(n):
        return rng.randbytes(n)

    def enc(b):
        return base64.b64encode(b).decode()

    def wrap(s, w=76):
        return "\n".join(s[i:i + w] for i in range(0, len(s), w))

    return [
        case("b64", "json_one_long_run", ['{"type":"image","data":"' + enc(blob(6000)) + '"}\nnext line, 日本語 \U0001f600\n'], xz=True),
        case("b64", "padding_0_1_2_in_three_texts", [
            "a: " + enc(blob(1500)) + "\n",  # 1500 % 3 == 0: no padding
            "no base64 here",
            "b: " + enc(blob(1499)) + " end",  # one '='
            "c, " + enc(blob(1501)) + "\né",  # '=='
        ]),
        case("b64", "mime_wrapped_76", [
            "From: a@b\nContent-Transfer-Encoding: base64\n\n" + wrap(enc(blob(3000))) + "\n\nmore text\n" + wrap(enc(blob(1400))) + "\n--end--\n",
        ]),
        case("b64", "several_runs_and_refused_runs", [
            "data:image/png;base64," + enc(blob(1500)) + ' list ["' + enc(blob(1500)) + '", "' + enc(blob(1500)) + '"] '
            "short " + enc(blob(30)) + " letters-only " + "A" * 100 + " digits-only " + "7" * 100 + " tail",
        ]),
        case("b64", "placeholder_candidates_taken", [
            "\x07 \x06 " + enc(blob(2100)) + "\n", "\x07" + enc(blob(2100)),  # the first two placeholders occur: \x05 is used
        ]),
    ]


# ------------------------------------------------------------------------------------------------------------------ main


def dump(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        f.write("\n")
    print(f"{path}: {os.path.getsize(path)} bytes, {len(obj['cases'])} cases")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--out", default="ref_dump/xforms_out")
    out = ap.parse_args().out
    os.makedirs(out, exist_ok=True)
    meta = {"python": sys.version.split()[0], "unidata": unicodedata.unidata_version}
    dump(os.path.join(out, "xforms_lnum2.json"), {"kind": "lnum2", **meta, "cases": lnum2_cases()})
    dump(os.path.join(out, "xforms_lnum2_edge.json"), {"kind": "lnum2", **meta, "cases": lnum2_edge_cases()})
    cases, tot = ncol_cases()
    print("ncol op counts (0 repeat, 1 literal, 2 new shape, 3 delta, 4 recent):", tot)
    dump(os.path.join(out, "xforms_ncol.json"), {"kind": "ncol", **meta, "nd": nd_ranges(), "cases": cases})
    dump(os.path.join(out, "xforms_b64.json"), {"kind": "b64", **meta, "cases": b64_cases()})


if __name__ == "__main__":
    main()
