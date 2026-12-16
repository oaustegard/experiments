"""Test vectors for web/codec/b64.js (DESIGN-3.md unit F4): the base64 runs transform of ilogs/archive/b64.py and its xz wrapper.

Runs INSIDE the jail only (it imports the ilogs source). Copy it to the jail dir, chown it to nobody, run it there:

    sh scripts/jail.sh -C /tmp/jail/ilogs -e PYTHONPATH=/tmp/jail/ilogs/.deps:/tmp/jail/ilogs -e ILOGS_HOME=/tmp/jail/ilogs/home \\
        -e ILOGS_DEVICE=cpu -e HF_HUB_OFFLINE=1 -e OMP_NUM_THREADS=2 -- python3 ref_dump/gen_b64.py [--out ref_dump/b64_out]

then read the output and copy b64.json to test/codec/vectors/.

A text is a string, or a list of pieces (a string, or ["rep", s, n] for s repeated n times) so that the two sampled-scan cases
(more than 1 Mi characters) stay small on disk. A case is {"name", "texts", "out", "taken", "reason", "probe": null | {"n", "sha256",
"out"}, "raw"?, "xz"?, "side"?}. out: the texts after the transform; reason: why it is or is not taken (not_sampled, no_ph,
small, compressible, taken); probe: the input length, sha256 and the compressed length of the preset-6 probe the reference ran;
raw: hex of the payload (b64.extract's second value); xz: hex of lzma.compress(raw, preset=9|EXTREME); side: hex of
fields.extract(texts, ("b64",)) (the wrapped payload in its side blob). Every taken case is checked against the reference's own
restore before it is written.
"""
import argparse
import base64
import hashlib
import json
import lzma
import os
import random

from ilogs.archive import b64 as B
from ilogs.archive import fields as F

R = random.Random(20261216)
XZ9E = 9 | lzma.PRESET_EXTREME


def rnd(n):
    return bytes(R.getrandbits(8) for _ in range(n))


def b64s(b, **kw):
    return base64.b64encode(b, **kw).decode("ascii")


def comp(n):
    """n bytes that LZMA shrinks well"""
    s = b"the quick brown fox jumps over the lazy dog 0123456789\n"
    return (s * (n // len(s) + 1))[:n]


def expand(t):
    return t if isinstance(t, str) else "".join(p if isinstance(p, str) else p[1] * p[2] for p in t)


def reason_of(texts):
    """re-derive why the reference does what it does (mirrors extract; the output itself comes from the reference)"""
    if next((c for c in B.PH if not any(c in t for t in texts)), None) is None:
        return "no_ph", None
    if not B._sampled(texts):
        return "not_sampled", None
    data = b"".join(b for t in texts for m in B.RUN_RE.finditer(t) for b in [B._ok(m.group())] if b is not None)
    if len(data) < B.MIN_BYTES:
        return "small", None
    probe = data[:1 << 20]
    out = len(lzma.compress(probe, preset=6))
    pr = {"n": len(probe), "sha256": hashlib.sha256(probe).hexdigest(), "out": out}
    return ("compressible" if out < (1 - B.MAX_SAVE) * len(probe) else "taken"), pr


CASES = []


def case(name, texts, out_pieces=None):
    """texts: list of text-specs; out_pieces: the expected output specs for the big cases (checked against the reference)"""
    full = [expand(t) for t in texts]
    out, raw = B.extract(full)
    reason, probe = reason_of(full)
    taken = bool(raw)
    assert taken == (reason == "taken"), name
    c = {"name": name, "texts": texts, "taken": taken, "reason": reason, "probe": probe}
    if out == full:
        c["out"] = None  # unchanged
    elif out_pieces is not None:
        assert [expand(t) for t in out_pieces] == out, name
        c["out"] = out_pieces
    else:
        assert sum(map(len, out)) < 200000, name + ": give out_pieces"
        c["out"] = out
    if taken:
        assert B.restore(out, raw) == full, name + ": reference does not invert"
        xz = lzma.compress(raw, preset=XZ9E)
        side, = (F.extract(full, ("b64",), _serial=True)[1],)
        assert F.extract(full, ("b64",), _serial=True)[0] == out
        c["raw"], c["xz"], c["side"] = raw.hex(), xz.hex(), side.hex()
    else:
        assert out == full, name + ": no-op must return the texts"
    CASES.append(c)


def run_chars(n_bytes, kind="rnd", **kw):
    return b64s((rnd if kind == "rnd" else comp)(n_bytes), **kw)


# --- the 4096-byte total, random content
for nb in (4095, 4096, 4097):
    case(f"one_run_{nb}_bytes", [f"key = {run_chars(nb)}\n"])
case("two_runs_sum_4096", [f"a {run_chars(2048)} b\n", f"c {run_chars(2048)} d\n"])
case("two_runs_sum_4095", [f"a {run_chars(2047)} b\n", f"c {run_chars(2048)} d\n"])

# --- the 64-character threshold
for ch, nb in ((60, 45), (64, 48), (68, 51)):
    case(f"runs_of_{ch}_chars_x120", ["\n".join(f"id {run_chars(nb)} ok" for _ in range(120)) + "\n"])
case("run_of_63_chars_plus_pad", ["\n".join(f"v {run_chars(47)}" for _ in range(120))])  # 64 chars with one "="
case("run_of_62_chars_plus_2pad", ["\n".join(f"v {run_chars(46)}" for _ in range(120))])  # 64 chars with "=="
case("runs_of_52_chars_below", ["\n".join(f"v {run_chars(39)}" for _ in range(200))])
case("many_64char_runs_over", ["\n".join(f'"{run_chars(48)}"' for _ in range(100))])

# --- padding kinds: 0, 1, 2 trailing "="
for k in range(3):
    case(f"padding_{k}", [run_chars(4800 + k) + "\n"])
case("mixed_padding_runs", ["\n".join(f"[{run_chars(100 + i)}]" for i in range(60))])

# --- alphabets
case("urlsafe_alphabet", [f"tok {b64s(rnd(5000), altchars=b'-_')}\n"])
case("urlsafe_with_dash_runs_short", ["\n".join(f"t {b64s(rnd(60), altchars=b'-_')}" for _ in range(100))])
case("standard_with_plus_slash", [f"k {b64s(bytes([251, 255, 254, 250, 239] * 1000))}\n" + f"x {run_chars(4200)}\n"])

# --- JSON, CRLF, neighbours
case("json_strings", ['{"id": 1, "data": "' + run_chars(3000) + '", "x": "' + run_chars(2000) + '"}\n'] * 1 +
     ['{"id": 2, "data": "' + run_chars(1500) + '"}\n'])
case("crlf_lines", ["\r\n".join(f"l{i}: {run_chars(300)}" for i in range(20)) + "\r\n"])
case("preceded_by_underscore", ["_" + run_chars(5000) + "\n"])
case("preceded_by_equals", ["x=" + run_chars(5000) + "\n"])
case("followed_by_word_char", [run_chars(5000) + "x\n"])
case("followed_by_underscore", [run_chars(5000) + "_\n"])
case("followed_by_triple_equals", [run_chars(4801) + "=\n"])
case("non_ascii_letter_neighbour", ["é" + run_chars(5000) + "\n", run_chars(3000) + "é\n"])
case("non_ascii_digit_neighbour", ["٣" + run_chars(5000) + "\n"])
case("astral_text_around", ["\U0001f600 " + run_chars(2500) + " \U0001f600\n", "𝒳" + run_chars(2000) + "\n"])
case("slash_neighbour_in_path", ["/usr/" + run_chars(5000) + "/x\n"])

# --- eligibility of one run
case("no_digit_run", [("Ab" * 40) + "\n" + run_chars(5000) + "\n"])
case("no_upper_run_only", [("ab12" * 40) + "\n"] * 100)
case("noncanonical_padding_bits", [("aB3d" * 20) + "AB==\n"] * 100)
case("canonical_padding_bits", [("aB3d" * 20) + "AA==\n"] * 100)

# --- the placeholder
case("ph_07_present", ["\x07 " + run_chars(5000) + "\n"])
case("ph_07_06_present", ["\x07\x06 " + run_chars(5000) + "\n"])
case("ph_all_present_noop", ["\x07\x06\x05\x04 " + run_chars(5000) + "\n"])
case("multi_texts_ph_in_second", [run_chars(3000) + "\n", "\x07\n" + run_chars(3000) + "\n", "plain\n"])

# --- the probe decides both ways
case("probe_random_taken", [run_chars(20000) + "\n"])
case("probe_compressible_noop", [run_chars(60000, "comp") + "\n"])
case("probe_mixed_borderline_taken", [f"{run_chars(15000)}\n{run_chars(750, 'comp')}\n"])
case("probe_mixed_borderline_noop", [f"{run_chars(15000)}\n{run_chars(1500, 'comp')}\n"])
case("probe_empty_texts", [])
case("probe_blank_text", [""])
case("no_runs_prose", ["The quick brown fox jumps over the lazy dog.\n" * 200])

# --- the sampled scan: more than 1 Mi characters in all
LINE = "2026-12-16T10:00:00Z [INFO] pid=42 request served in 12 ms\n"
RUN = run_chars(9000)
filler = ["rep", LINE, 20000]  # 1,160,000 characters
case("sampled_big_run_at_start_taken", [[RUN + "\n", filler]], [["\x07\n", filler]])
case("sampled_big_run_between_windows_noop", [[filler, "\n" + RUN + "\n", ["rep", LINE, 1000]]])
case("sampled_big_two_texts_taken", [[RUN + "\n", ["rep", LINE, 10000]], [["rep", LINE, 10000]]], [["\x07\n", ["rep", LINE, 10000]], [["rep", LINE, 10000]]])
PAD = (1 << 20) - len(RUN) - 2
case("sampled_total_exactly_1mi_scans_all", [[["rep", "a", PAD], "\n", RUN, "\n"]], [[["rep", "a", PAD], "\n\x07\n"]])
case("sampled_total_1mi_plus_1", [[["rep", "a", PAD + 1], "\n", RUN, "\n"]], [[["rep", "a", PAD + 1], "\n\x07\n"]])

assert len(CASES) >= 30, len(CASES)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="ref_dump/b64_out")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    path = os.path.join(a.out, "b64.json")
    with open(path, "w") as f:
        json.dump({"python": __import__("sys").version.split()[0], "xz_preset": XZ9E, "cases": CASES}, f)
    for c in CASES:
        print(f"{c['name']:44s} {c['reason']:12s} probe={c['probe'] and c['probe']['out']}")
    print(len(CASES), "cases ->", path, os.path.getsize(path), "bytes")
