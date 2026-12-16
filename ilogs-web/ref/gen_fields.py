"""Generate field-restorer test vectors from ilogs/archive/fields.py (the reference `extract`, `restore` and `_ts_format`).

Runs ONLY inside the jail, as a file under the jail directory (nobody cannot read the scratchpad):

    cp ref/gen_fields.py /tmp/jail/ilogs/ref_dump/ && chown -R nobody:nogroup /tmp/jail/ilogs/ref_dump
    sh scripts/jail.sh -C /tmp/jail/ilogs -e PYTHONPATH=/tmp/jail/ilogs/.deps:/tmp/jail/ilogs \\
        -e ILOGS_HOME=/tmp/jail/ilogs/home -e ILOGS_DEVICE=cpu -e HF_HUB_OFFLINE=1 -e OMP_NUM_THREADS=1 \\
        -- python3 ref_dump/gen_fields.py [OUTDIR]

OUTDIR defaults to ref_dump/fields_out next to this file. It receives fields_ts.json, fields_hex.json, fields_id.json,
fields_mixed.json (lists of vectors) and fields_ts_format.json. Read them before committing: the jail can read any
world-readable file, and what it writes is the only way out.

A vector: {name, kinds, texts (the originals), extracted (texts with placeholders), side_xz (hex: the blob as `extract`
returns it, xz payloads), side_raw (hex: the blob as compact archives hand it to `restore`: every payload b"\\x00" + raw
bytes), pieces: [[kind byte, placeholder, payload length of side_raw], ...]}. The generator asserts the reference
`restore` returns `texts` from both blobs. Kinds are restricted to ts, hex, id (and the pseudo-kind dec10).
"""
import calendar
import json
import lzma
import os
import random
import sys
import time

# the plain-Python scan path: no numba, no forked workers (same match starts, fields.py:360-395)
os.environ["ILOGS_FIELDS_SCAN"] = "re"
os.environ["ILOGS_FIELDS_PROCS"] = "1"
os.environ["ILOGS_FIELDS_PAR"] = "0"
sys.path.insert(0, "/tmp/jail/ilogs")
from ilogs.archive import fields as F

here = os.path.dirname(os.path.abspath(__file__))
out_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "fields_out")
os.makedirs(out_dir, exist_ok=True)
rng = random.Random(20261216)

SECS0 = 62135596800  # 0001-01-01 to 1970-01-01
MAX_SECS = SECS0 + calendar.timegm((9999, 12, 31, 23, 59, 59))
B62 = F.B62


def parse_side(side):
    n, p = F._ruv(side, 0)
    pieces = []
    for _ in range(n):
        kb = side[p]
        p += 1
        L, p = F._ruv(side, p)
        ph = side[p:p + L].decode()
        p += L
        L, p = F._ruv(side, p)
        pieces.append((kb, ph, side[p:p + L]))
        p += L
    assert p == len(side)
    return pieces


def rawize(side):
    """the side blob as compact.read hands it to restore: every payload b"\\x00" + the raw bytes (compact.py:350)"""
    pieces = parse_side(side)
    out = bytearray()
    F._uv(len(pieces), out)
    for kb, ph, pay in pieces:
        e, raw = ph.encode(), b"\x00" + lzma.decompress(pay)
        out.append(kb)
        F._uv(len(e), out)
        out += e
        F._uv(len(raw), out)
        out += raw
    return bytes(out)


def vector(name, texts, kinds):
    ex, side = F.extract(texts, kinds, _serial=True)
    assert F.restore(ex, side) == texts, name
    raw = rawize(side)
    assert F.restore(ex, raw) == texts, name
    return {
        "name": name,
        "kinds": list(kinds),
        "texts": texts,
        "extracted": ex,
        "side_xz": side.hex(),
        "side_raw": raw.hex(),
        "pieces": [[kb, ph, len(pay)] for kb, ph, pay in parse_side(raw)],
    }


def write(name, obj):
    path = os.path.join(out_dir, name)
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"{name}: {os.path.getsize(path)} bytes")


def rand_hex(n, upper=False):
    s = "".join(rng.choice("0123456789abcdef") for _ in range(n))
    return s.upper() if upper else s


def rand_uuid(upper=False):
    h = rand_hex(32, upper)
    return f"{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}"


def rand_digits(n, lead_zero=False):
    s = "".join(rng.choice("0123456789") for _ in range(n))
    return "0" + s[1:] if lead_zero else s


def rand_id(prefix, n):
    while True:
        body = "".join(rng.choice(B62) for _ in range(n))
        if any(c.isdigit() for c in body) and any(c.isupper() for c in body) and any(c.islower() for c in body):
            return prefix + body


def stamp(secs, f=0, sep="T", fs=".", tz="Z", frac=None):
    """a timestamp string for seconds since the Unix epoch, written the way the extractor accepts it; f fraction digits, a
    random fraction (a third of them with trailing zeros) unless `frac` is given"""
    g = time.gmtime(secs)
    s = f"{g.tm_year:04d}-{g.tm_mon:02d}-{g.tm_mday:02d}{sep}{g.tm_hour:02d}:{g.tm_min:02d}:{g.tm_sec:02d}"
    if f:
        fr = rng.randrange(10 ** f) if frac is None else frac
        if frac is None and rng.random() < 0.35:
            k = rng.randrange(f + 1)
            fr = fr // 10 ** k * 10 ** k
        s += fs + f"{fr:0{f}d}"
    return s + tz


# ---- ts -------------------------------------------------------------------------------------------------------------------
ts_vectors = []
ts_vectors.append(vector("ts_shapes", [
    "2026-12-16T05:29:57Z started\n2026-12-16 05:29:57 plain\nts=2026-12-16T05:29:57.5Z\n2026-12-16T05:29:57.123456Z",
    (
        "2026-12-16 05:29:57,250+01:00 comma\n2026-12-16T05:29:57.000000001-0530 nano\n"
        "2026-12-16T05:29:57.100000000Z z8\n2026-12-16T05:29:58.000Z z3\n2026-12-16T05:29:58.120Z z1"
    ),
    "2026-12-16T05:29:57Z 2026-12-16T05:29:56Z 2026-12-16T05:29:57Z back and forth",
    "",
    "no timestamps here at all",
], ("ts",)))
ts_vectors.append(vector("ts_calendar_edges", [
    (
        "0001-01-01T00:00:00Z\n0001-01-01 00:00:00.000000001Z\n0001-12-31T23:59:59Z\n0004-02-29T00:00:00Z\n"
        "0100-02-28T12:00:00Z\n0100-03-01T12:00:00Z\n0400-02-29T12:00:00Z\n1600-02-29T01:02:03Z\n"
        "1700-03-01T00:00:00Z\n1900-02-28T23:59:59Z\n1900-03-01T00:00:00Z\n1969-12-31T23:59:59Z\n"
        "1970-01-01T00:00:00Z\n2000-02-29T12:00:00Z\n2000-03-01T00:00:00Z"
    ),
    (
        "2024-02-29T23:59:59.999999999Z\n2100-02-28T00:00:00Z\n2100-03-01T00:00:00Z\n2400-02-29T00:00:00Z\n"
        "9999-12-31T23:59:59.999999999Z\n0001-01-01T00:00:00Z\n9999-12-31T23:59:59Z\n"
        "0001-01-01 00:00:00.000000000Z"
    ),
    "2026-01-01T00:00:00Z\n2026-12-31T23:59:59Z\n2026-06-30T23:59:59Z\n2026-07-01T00:00:00Z",
], ("ts",)))
ts_vectors.append(vector("ts_refused", [
    (
        "2100-02-29T00:00:00Z 1900-02-29T00:00:00Z 2026-13-01T00:00:00Z 2026-00-10T00:00:00Z 2026-12-00T00:00:00Z\n"
        "2026-12-16T24:00:00Z 2026-12-16T05:60:00Z 2026-12-16T05:29:60Z 0000-01-01T00:00:00Z\n"
        "12026-12-16T05:29:57Z 2026-12-16T05:29:578 2026-12-16T05:29:57Z9 2026-12-16T05:29:57.1234567890 end\n"
        "\u0662\u0660\u0662\u0666-12-16 05:29:57 arabic-indic year; "
        "2026-12-16 05:29:57+\u0660\u0661:\u0660\u0660 arabic tz\n"
        "2026-12-16 05:29:57 kept 2026-12-16T05:29:57.123456789Z kept too"
    ),
], ("ts",)))
big = [
    "0001-01-01T00:00:00.000000001Z", "9999-12-31T23:59:59.999999999Z", "0001-01-01T00:00:00.000000001Z",
    "5000-06-15T12:00:00.123456789Z", "1970-01-01T00:00:00.000000000Z", "9999-12-31T23:59:59.999999999Z",
    "2026-12-16T05:29:57Z", "0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "0001-01-01T00:00:00.5Z",
]
ts_vectors.append(vector("ts_big_deltas", ["\n".join(big), " ".join(reversed(big))], ("ts",)))
# 300 distinct shapes: the table index passes 255 and takes the escape
many = []
for i in range(300):
    many.append(stamp(1_700_000_000 + rng.randrange(10 ** 6), tz=f"+{i // 10:02d}:{i % 10:02d}", sep=rng.choice("T ")))
ts_vectors.append(vector("ts_300_shapes", ["\n".join(many[:150]), "\n".join(many[150:])], ("ts",)))
logs = []
for _ in range(3):
    t = rng.randrange(1_600_000_000, 1_900_000_000)
    ls = []
    for _ in range(60):
        t += rng.choice([0, 0, 1, 1, 2, 5, 60, 3600, 86400 * 3])
        f = rng.choice([0, 0, 0, 3, 3, 6, 9, 1])
        ls.append(f"{stamp(t, f)} INFO step done")
    logs.append("\n".join(ls))
ts_vectors.append(vector("ts_log", logs, ("ts",)))
write("fields_ts.json", ts_vectors)

# ---- hex, dec10 -----------------------------------------------------------------------------------------------------------
hex_texts = [
    "uuid {u1} and {u1} again, upper {U1}, {U1}.\nrun {h16}/{h17}/{h31}/{h64} lower; RUN {H16} {H33} {H64}\n".format(
        u1=rand_uuid(), U1=rand_uuid(True), h16=rand_hex(16), h17=rand_hex(17), h31=rand_hex(31), h64=rand_hex(64),
        H16=rand_hex(16, True), H33=rand_hex(33, True), H64=rand_hex(64, True)),
    "digits only: {a} {b} {c} {d}\nleading zeros {e} {f}\n".format(
        a=rand_digits(16), b=rand_digits(32), c=rand_digits(64), d=rand_digits(17),
        e=rand_digits(20, True), f="0" * 16),
    (
        f"boundaries: x{rand_hex(15)} {rand_hex(65)} _{rand_hex(16)}_ {rand_hex(16)}g "
        f"mixedcase {rand_hex(8) + rand_hex(8, True)} 0x{rand_hex(20)}\n"
    ),
    "",
    "no fields",
]
hex_vectors = [vector("hex_dec10", hex_texts, ("hex", "dec10")), vector("hex_nodec10", hex_texts, ("hex",))]
pool = [rand_uuid() for _ in range(12)] + [rand_hex(rng.randrange(16, 65)) for _ in range(12)] + \
    [rand_hex(rng.randrange(16, 65), True) for _ in range(6)] + [rand_digits(rng.randrange(16, 65)) for _ in range(6)] + \
    [rand_uuid(True) for _ in range(4)]
lru_texts = []
for _ in range(3):
    ls = []
    for _ in range(70):
        # recency-skewed picks: repeats at every rank, new values now and then
        v = rng.choice(pool[:6]) if rng.random() < 0.4 else rng.choice(pool)
        ls.append(f"k={v}")
    lru_texts.append("\n".join(ls))
hex_vectors.append(vector("hex_lru_ranks", lru_texts, ("hex", "dec10")))
hex_vectors.append(vector("hex_lru_ranks_nodec10", lru_texts, ("hex",)))
write("fields_hex.json", hex_vectors)

# ---- id -------------------------------------------------------------------------------------------------------------------
id_pool = [rand_id("toolu_", rng.randrange(16, 41)) for _ in range(8)] + [rand_id("call_", rng.randrange(16, 41)) for _ in range(6)] + \
    [rand_id("msg_", rng.randrange(16, 41)) for _ in range(4)] + [rand_id("chatcmpl_", 24), rand_id("ab_", 16), rand_id("req_", 40)] + \
    ["toolu_0" + rand_id("", 20)[1:] + "A1b", "msg_0000000000000000000A00b0"]
id_texts = []
for _ in range(3):
    ls = []
    for _ in range(40):
        v = rng.choice(id_pool[:5]) if rng.random() < 0.4 else rng.choice(id_pool)
        ls.append(f"id {v} done")
    id_texts.append("\n".join(ls))
id_texts.append("refused: toolu_short abc_0123456789abcdefABCDEFGH toolu_abcdefghijklmnopqrstuvwxyzABCDEF Toolu_" + rand_id("", 20) +
                " x" + rand_id("call_", 16) + " " + rand_id("call_", 41) + " " + rand_id("call_", 40) + "_")
id_vectors = [vector("id_pool", id_texts, ("id",))]
id_vectors.append(vector("id_first_only", [id_pool[0] + " " + id_pool[1]], ("id",)))
write("fields_id.json", id_vectors)

# ---- mixed ----------------------------------------------------------------------------------------------------------------
mixed = []
all_kinds = ("ts", "hex", "id", "dec10")
hexes, ids = pool[:10], id_pool[:10]
lines = []
t = 1_760_000_000
for i in range(50):
    t += rng.choice([0, 1, 2, 30])
    lines.append(f"{stamp(t, rng.choice([0, 3, 6]))} [{i}] req={rng.choice(hexes)} tool_use_id={rng.choice(ids)} "
                 f"n={rand_digits(16)} 日本語 \U0001f600 ok")
mixed.append(vector("mixed_log", ["\n".join(lines[:25]), "\n".join(lines[25:]), "", "just text \U0001f600"], all_kinds))
mixed.append(vector("mixed_ph_in_text", [
    "has \x1d and \x1c and \x1f inside, then " + stamp(1_700_000_000) + " " + rand_uuid() + " " + rand_id("call_", 24),
    "again \x17 \x14 \x11 " + stamp(1_700_000_100, 3) + " " + rand_uuid() + " " + rand_id("toolu_", 30),
], all_kinds))
mixed.append(vector("mixed_ph_exhausted", [
    "\x1f \x11 \x10 \x0f " + stamp(1_700_000_000) + " " + rand_uuid() + " " + rand_id("call_", 24),
    "\x1d \x17 \x16 \x15 " + stamp(1_700_000_001) + " " + rand_uuid(),
], all_kinds))
mixed.append(vector("mixed_order", ["{} {} {}".format(stamp(1_700_000_000, 9), rand_hex(40), rand_id("msg_", 22))], ("id", "hex", "ts")))
mixed.append(vector("empty_inputs", ["", "no fields in this one", ""], all_kinds))
mixed.append(vector("no_texts", [], all_kinds))
write("fields_mixed.json", mixed)


# ---- _ts_format: the reference formatter on values around every calendar edge ---------------------------------------------
def shape_for(f, sep, fs, tz):
    return sep + (fs if f else "") + str(f) + tz


edge_dates = [(1, 1, 1), (1, 12, 31), (4, 2, 29), (4, 3, 1), (100, 2, 28), (100, 3, 1), (400, 2, 29), (1600, 2, 29), (1700, 3, 1),
              (1900, 2, 28), (1900, 3, 1), (1969, 12, 31), (1970, 1, 1), (2000, 2, 29), (2000, 3, 1), (2024, 2, 29), (2100, 2, 28),
              (2100, 3, 1), (2400, 2, 29), (2026, 12, 16), (9999, 12, 31)]
secs_list = []
for y, m, d in edge_dates:
    for hms in ((0, 0, 0), (23, 59, 59), (12, 34, 56)):
        secs_list.append(calendar.timegm((y, m, d) + hms) + SECS0)
secs_list += [rng.randrange(MAX_SECS + 1) for _ in range(120)] + [0, 1, 59, 60, 3599, 3600, 86399, 86400, SECS0 - 1, SECS0, SECS0 + 1, MAX_SECS]
fmt = []
for secs in secs_list:
    f = rng.randrange(10)
    shape = shape_for(f, rng.choice("T "), rng.choice(".,"), rng.choice(["", "Z", "+01:00", "-0530"]))
    v = secs * 10 ** f + (rng.randrange(10 ** f) if f else 0)
    fmt.append([shape, str(v), F._ts_format(shape, v)])
write("fields_ts_format.json", fmt)
