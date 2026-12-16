"""Write test/codec/vectors/hoist_cases.json and pua_cases.json: expected outputs of the reference's own functions.

The functions below are copied from ilogs (pure stdlib; /tmp/jail/ilogs/ilogs/archive/hoist.py, ilogs/api.py:645-660):
`hoist`/`unhoist` and `_pua`/`_unpua`. Nothing here imports ilogs. Seeded, so a rerun writes the same files.

    python3 test/codec/gen_hoist_pua.py

hoist_cases.json  cases of {name, text, hoisted, flag, result}: `hoisted` is hoist(text)'s output, `flag` its flag, and
                  `result` is what unhoist(hoisted) gives: {"ok": str}, {"error": message}, or
                  {"roundtrip": true} when it is `text` itself. Cases with no `text` are
                  hand-made inputs of unhoist alone (malformed ones, lone surrogates).
pua_cases.json    cases of {name, hex, text, nbad} (data, _pua(data)) and unpua cases {name, text, result}, plus
                  "systematic" entries the test regenerates byte for byte and checks by sha256.
"""
import hashlib
import json
import os
import random
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "vectors")

# ---- copied from ilogs/archive/hoist.py -------------------------------------------------------------------------------
MARK = '"\x1e"'
SEP = "\x1e\x1e"
END = "\n\x1e"


def _literals(line):
    """(start, end) of every string literal in one JSON line (keys included): a scan that honours escapes."""
    out, i = [], line.find('"')
    while i >= 0:
        j = i + 1
        while True:
            k = line.find('"', j)
            if k < 0:
                raise ValueError("unterminated string")
            b = k - 1
            while b > i and line[b] == "\\":
                b -= 1
            if (k - 1 - b) % 2 == 0:  # an even number of backslashes before the quote: it closes the literal
                break
            j = k + 1
        out.append((i, k + 1))
        i = line.find('"', k + 1)
    return out


def _is_key(line, end):
    j = end
    while j < len(line) and line[j] in " \t\r":
        j += 1
    return j < len(line) and line[j] == ":"


def hoist(text, t=64):
    """(transformed text, True) for JSON lines text with at least one hoisted literal, else (text, False)."""
    if not text or "\x1e" in text:
        return text, False
    skel, body = [], []
    try:
        for line in text.split("\n"):
            if line.strip():
                json.loads(line)  # every non-empty line must be JSON
            parts, p = [], 0
            for a, b in _literals(line):
                if b - a - 2 < t or _is_key(line, b):
                    continue
                v = json.loads(line[a:b])
                if len(v) < t or "\x1e" in v or json.dumps(v, ensure_ascii=False) != line[a:b]:
                    continue
                parts += [line[p:a], MARK]
                body.append(v)
                p = b
            parts.append(line[p:])
            skel.append("".join(parts))
    except ValueError:
        return text, False
    if not body:
        return text, False
    out = "\n".join(skel) + SEP + "".join(v + END for v in body)
    return (out, True) if unhoist(out) == text else (text, False)


def unhoist(out):
    """The original text from hoist's output (outputs with the flag True)."""
    k = out.find(SEP)
    if k < 0 or not out.endswith(END):
        raise ValueError("not a hoisted text")
    skel, vals = out[:k], out[k + len(SEP):-len(END)].split(END)
    parts = skel.split(MARK)
    if len(parts) != len(vals) + 1:
        raise ValueError("hoisted strings do not match the markers")
    return parts[0] + "".join(json.dumps(v, ensure_ascii=False) + p for v, p in zip(vals, parts[1:]))


# ---- copied from ilogs/api.py:645-660 ----------------------------------------------------------------------------------
_PUA_IN = re.compile("[-\udc80-\udcff]")
_PUA_OUT = re.compile("[-]")


def _pua(data):
    """(text, number of non-UTF-8 bytes) of data that is not valid UTF-8: each byte b outside valid UTF-8 (always 0x80-0xFF)
    becomes the private-use character U+E000+b, and characters already in U+E080-U+E0FF become the PUA characters of their
    three UTF-8 bytes, so _unpua inverts it exactly. The model codes such text far better than patched-out bytes."""
    s = data.decode("utf-8", "surrogateescape")
    nbad = [0]

    def sub(m):
        c = m.group()
        nbad[0] += c >= "\udc80" and c <= "\udcff"
        return "".join(chr(0xE000 + b) for b in c.encode("utf-8", "surrogateescape"))
    return _PUA_IN.sub(sub, s), nbad[0]


def _unpua(text):
    return _PUA_OUT.sub(lambda m: chr(0xDC00 + ord(m.group()) - 0xE000), text).encode("utf-8", "surrogateescape")


# ---- vectors -----------------------------------------------------------------------------------------------------------
def unhoist_result(s):
    try:
        return {"ok": unhoist(s)}
    except ValueError as e:
        return {"error": str(e)}


def hoist_case(name, text, t=64):
    out, flag = hoist(text, t)
    res = unhoist_result(out)
    if res.get("ok") == text:
        res = {"roundtrip": True}  # unhoist(hoisted) == text
    c = {"name": name, "text": text, "hoisted": out, "flag": flag, "result": res}
    if t != 64:
        c["t"] = t
    return c


def no_adjacent_lone_surrogates(s):
    """a JS string has no lone surrogate pair: a high one followed by a low one would read back as one character"""
    return not re.search("[\ud800-\udbff][\udc00-\udfff]", s)


def hoist_cases():
    L = "word " * 20  # 100 characters
    cases = [
        hoist_case("one long value", json.dumps({"id": 1, "text": L.strip() + "\nsecond line"}, ensure_ascii=False)),
        hoist_case("two lines, trailing newline", "\n".join(json.dumps({"n": i, "msg": f"{i} " + L}, ensure_ascii=False) for i in range(2)) + "\n"),
        hoist_case("blank lines between", json.dumps({"a": L}) + "\n\n\n" + json.dumps({"b": L + "x"}) + "\n\n"),
        hoist_case("crlf line ends", json.dumps({"a": L}) + "\r\n" + json.dumps({"b": L}) + "\r\n"),
        hoist_case("long key is not hoisted", json.dumps({"k" * 90: L, "v" * 80: 3}, ensure_ascii=False)),
        hoist_case("long key, short value", json.dumps({"k" * 90: "short"})),
        hoist_case("key then value of the same text", json.dumps({L: L}, ensure_ascii=False)),
        hoist_case("value just below and at the threshold", json.dumps({"a": "x" * 63, "b": "y" * 64, "c": "z" * 65})),
        hoist_case("threshold 8", json.dumps({"a": "abcdefgh", "b": "abcdefg"}), t=8),
        hoist_case("escapes: quote backslash tab newline", json.dumps({"s": ('say "hi"\tback\\slash\n' * 6)}, ensure_ascii=False)),
        hoist_case("value ends with a backslash", json.dumps({"s": "x" * 70 + "\\"}, ensure_ascii=False)),
        hoist_case("value ends with a newline", json.dumps({"s": "x" * 70 + "\n"}, ensure_ascii=False)),
        hoist_case("value is only newlines", json.dumps({"s": "\n" * 80}, ensure_ascii=False)),
        hoist_case("value starts and ends with quotes", json.dumps({"s": '"' + "q" * 70 + '"'}, ensure_ascii=False)),
        hoist_case("escaped backslash then n", json.dumps({"s": "a\\n" * 30}, ensure_ascii=False)),
        hoist_case("CJK", json.dumps({"s": "日志压缩测试，字节级别的模型。" * 8}, ensure_ascii=False)),
        hoist_case("emoji and astral", json.dumps({"s": "rocket \U0001f680 test \U0001f9ea tube " * 5}, ensure_ascii=False)),
        hoist_case("combining marks and BOM", json.dumps({"s": "é café ﻿ " * 10}, ensure_ascii=False)),
        hoist_case("line and paragraph separators, DEL", json.dumps({"s": "a b c\x7fd " * 12}, ensure_ascii=False)),
        hoist_case("all C0 controls in one value", json.dumps({"s": "".join(chr(i) for i in range(32) if i != 0x1e) * 3}, ensure_ascii=False)),
        hoist_case("NUL and short escapes", json.dumps({"s": ("\x00\b\f\r\x0b\x1f" + "ab") * 12}, ensure_ascii=False)),
        hoist_case("source escaped with ensure_ascii: not hoisted", json.dumps({"s": "café 日本 " * 12})),
        hoist_case("one escaped literal stays, one plain is hoisted", '{"a":"\\u00e9' + "x" * 70 + '","b":"' + "y" * 70 + '"}'),
        hoist_case("upper-case hex and \\/ in source: not hoisted", '{"a":"\\u000A' + "x" * 70 + '","b":"\\/' + "y" * 70 + '"}'),
        hoist_case("whitespace around colon", '{"a" \t: \r"' + "x" * 70 + '" , "b" : "' + "y" * 70 + '"}'),
        hoist_case("nested arrays and objects", json.dumps({"a": [L, {"b": [L + "1", {"c": L + "2"}]}], "d": None, "e": 1.5, "f": [True]}, ensure_ascii=False)),
        hoist_case("top-level string line", json.dumps(L)),
        hoist_case("top-level array line", json.dumps([L, L + "x"])),
        hoist_case("top-level numbers", "1\n2\n" + json.dumps({"a": L})),
        hoist_case("indented JSON on one line", "  " + json.dumps({"a": L}) + "   "),
        hoist_case("same value twice", json.dumps({"a": L, "b": L})),
        hoist_case("value contains the marker text", json.dumps({"a": '"' + "x" * 70 + '"'}) + "\n" + json.dumps({"b": L})),
        hoist_case("the value that looks like the end token", json.dumps({"a": "x" * 70 + "\n", "b": "\n" + "y" * 70}, ensure_ascii=False)),
        # no hoist
        hoist_case("not JSON: plain log text", "2026-12-12T00:00:00Z [INFO] " + L + "\nsecond line\n"),
        hoist_case("not JSON: one bad line among good ones", json.dumps({"a": L}) + "\nnot json\n" + json.dumps({"b": L})),
        hoist_case("JSON lines, no long value", "\n".join(json.dumps({"i": i, "s": "short"}) for i in range(5))),
        hoist_case("empty text", ""),
        hoist_case("only newlines", "\n\n"),
        hoist_case("text holds U+001E", json.dumps({"a": L}) + "\x1e"),
        hoist_case("value holds U+001E, so it stays in place", json.dumps({"a": L + "\x1e", "b": L}, ensure_ascii=False)),
        hoist_case("unterminated string", '{"a": "' + L),
    ]
    # zip-side traps: Python json.loads vs JSON.parse, str.strip vs trim, code points vs UTF-16 units, line ends
    V = "w" * 70
    q = json.dumps(V)
    zip_side = {
        "NaN number": '{"n": NaN, "s": ' + q + "}",
        "Infinity and -Infinity": '[Infinity, -Infinity, ' + q + "]",
        "-NaN is invalid": '[-NaN, ' + q + "]",
        "--Infinity is invalid": '[--Infinity, ' + q + "]",
        "NaN inside a string only": json.dumps({"s": "NaN " + V}),
        "NaNNaN is invalid": "[NaNNaN, " + q + "]",
        "lone Infinity line": "Infinity\n" + json.dumps({"s": V}),
        "4300-digit integer": '{"n": ' + "1" * 4300 + ', "s": ' + q + "}",
        "4301-digit integer": '{"n": ' + "1" * 4301 + ', "s": ' + q + "}",
        "4301-digit float": '{"n": ' + "1" * 4301 + '.5, "s": ' + q + "}",
        "4301-digit negative integer": '{"n": -' + "1" * 4301 + ', "s": ' + q + "}",
        "4301-digit exponent": '{"n": ' + "1" * 4301 + 'e1, "s": ' + q + "}",
        "blank line: CR only inside line": json.dumps({"s": V}) + "\r",
        "blank line: lone CR line": json.dumps({"s": V}) + "\n\r\n" + json.dumps({"t": V}),
        "blank line: CR between lines is not a separator": json.dumps({"s": V}) + "\r" + json.dumps({"t": V}),
        "blank line: CRLF throughout": (json.dumps({"s": V}) + "\r\n") * 3,
        "blank line: vertical tab": json.dumps({"s": V}) + "\n\x0b\n",
        "blank line: form feed": json.dumps({"s": V}) + "\n\x0c\n",
        "blank line: U+001C..U+001F, but not 1E": json.dumps({"s": V}) + "\n\x1c\x1d\x1f\n",
        "blank line: U+0085": json.dumps({"s": V}) + "\n\x85\n",
        "blank line: NBSP and ideographic space": json.dumps({"s": V}) + "\n\xa0\u3000\n",
        "blank line: line and paragraph separators": json.dumps({"s": V}) + "\n\u2028\u2029\n",
        "blank line: en space .. hair space": json.dumps({"s": V}) + "\n\u2000\u200a\u202f\u205f\u1680\n",
        "blank line: zero-width space is not blank": json.dumps({"s": V}) + "\n\u200b\n",
        "blank line: BOM is not blank": json.dumps({"s": V}) + "\n\ufeff\n",
        "blank line: BOM before JSON": "\ufeff" + json.dumps({"s": V}),
        "JSON line with NBSP around it": "\xa0" + json.dumps({"s": V}),
        "JSON line with vertical tab around it": "\x0b" + json.dumps({"s": V}),
        "JSON line with trailing tab and CR": json.dumps({"s": V}) + "\t\r",
        "short by code points, long by UTF-16 units": json.dumps({"s": "\U0001f680" * 40}, ensure_ascii=False),
        "just 64 astral code points": json.dumps({"s": "\U0001f680" * 64}, ensure_ascii=False),
        "63 astral code points": json.dumps({"s": "\U0001f680" * 63}, ensure_ascii=False),
        "literal long, value short (escapes)": json.dumps({"s": "\n" * 40}, ensure_ascii=False),
        "literal of 64 chars, value of 62": '{"s": "' + "\\n" * 31 + '"}',
        "literal of 66 chars, value of 64": '{"s": "' + "a" * 62 + '\\n\\n"}',
        "ensure_ascii astral pair escapes": json.dumps({"s": "\U0001f680" * 70}),
        "non-ASCII digits in a value": json.dumps({"s": "\u0661\u0662" * 40}, ensure_ascii=False),
        "lone surrogate escape in source": '{"s": "' + "\\ud800" + "a" * 70 + '"}',
        "lone surrogate raw in value": '{"s": "' + "\ud800" + "a" * 70 + '"}',
        "lone low surrogate raw in value": '{"s": "' + "a" * 35 + "\udc00" + "a" * 35 + '"}',
        "lone surrogates only": '{"s": "' + "\ud800" * 70 + '"}',
        "raw control char in a string is invalid": '{"s": "' + "a" * 35 + "\t" + "a" * 35 + '"}',
        "raw newline in a string splits the line": '{"s": "' + "a" * 35 + "\n" + "a" * 35 + '"}',
        "single quotes": "{'s': '" + V + "'}",
        "trailing comma": '{"s": ' + q + ",}",
        "two values on one line": q + " " + q,
        "key with spaces before colon": '{"' + "k" * 70 + '"   :   ' + q + "}",
        "key then newline then colon is not a key": '{"' + "k" * 70 + '"\n:' + q + "}",
        "string at top level, key-like": q + ":",
        "object key long, value long": json.dumps({"k" * 70: V}),
        "array of long strings": json.dumps([V, V + "a", V + "b"]),
        "short strings only": json.dumps({"a": "x", "b": "yy"}),
        "empty lines only with spaces": "  \n \t \n",
        "value with U+2028 and DEL": json.dumps({"s": "a\u2028b\x7f" * 20}, ensure_ascii=False),
        "escape of slash in source": '{"s": "' + "a\\/b" * 20 + '"}',
        "deep nesting": "[" * 50 + q + "]" * 50,
        "negative zero and exponents": '{"a": -0, "b": 1E+5, "c": -1.5e-3, "s": ' + q + "}",
        "leading zero is invalid": '{"a": 01, "s": ' + q + "}",
        "plus sign is invalid": '{"a": +1, "s": ' + q + "}",
        "bare word is invalid": '{"a": nan, "s": ' + q + "}",
        "true false null": '{"a": true, "b": false, "c": null, "s": ' + q + "}",
        "NaN as an object key position is invalid": "{NaN: " + q + "}",
        "value NaN after long string": '{"s": ' + q + ', "n": NaN}\n{"n": -Infinity}',
    }
    for name, text in zip_side.items():
        assert no_adjacent_lone_surrogates(text), name
        cases.append(hoist_case("zip: " + name, text))
    for t in (0, 1, 2, 5, 70):
        cases.append(hoist_case(f"zip: threshold {t}", json.dumps({"a": "ab", "bb": "abcdef", "c": "x" * 5, "d": "é" * 70}, ensure_ascii=False), t=t))
    # hand-made inputs of unhoist alone: malformed ones and values that hoist never produces
    skel = '{"a":' + MARK + ',"b":' + MARK + "}"
    hand = {
        "no separator": "plain text\n\x1e",
        "no end token": skel + SEP + "abc\n",
        "empty": "",
        "separator only": SEP,
        "separator and end only": SEP + END,
        "fewer values than markers": skel + SEP + "one" + END,
        "more values than markers": '{"a":' + MARK + "}" + SEP + "one" + END + "two" + END,
        "no marker, one value": "{}" + SEP + "one" + END,
        "markers, no body": skel + SEP,
        "empty values": skel + SEP + END + END,
        "marker text inside a value": "{" + MARK + "}" + SEP + "a" + END,
        "first separator wins": "x" + SEP + "y" + SEP + "z" + END,
        "end token right after the separator": MARK + SEP + END,
        "lone high surrogate in a value": MARK + SEP + "a\ud800b" + END,
        "lone low surrogate in a value": MARK + SEP + "a\udfffb" + END,
        "lone surrogates and a backslash text": MARK + SEP + "\\ud800 \udc00x \\\\udc00 \ud800" + END,
        "surrogate pair in a value": MARK + SEP + "a\U0001f600b" + END,
        "two markers, one lone surrogate": MARK + "," + MARK + SEP + "\ud800" + END + "z" + END,
    }
    for name, s in hand.items():
        assert no_adjacent_lone_surrogates(s)
        cases.append({"name": "unhoist only: " + name, "hoisted": s, "result": unhoist_result(s)})
    return cases


ALPHABET = (
    list("abcdefghijklmnopqrstuvwxyz ABCDEF0123456789 ,.:;-_/")
    + ['"', '"', "\\", "\\", "\n", "\t", "\r", "\x00", "\x01", "\x1f", "\x7f", "\b", "\f", "{", "}", "[", "]", ":", ","]
    + list("éüñßøåÅ€£日本語字節模型中文한국어ありがとう") + [" ", " ", "﻿", "́", " ", "‍"]
    + ["\U0001f680", "\U0001f9ea", "\U0001f600", "\U00010348", "\U0002a6d6"]
)


def rand_str(rng, lo, hi):
    n = rng.randint(lo, hi)
    return "".join(rng.choice(ALPHABET) for _ in range(n))


def rand_value(rng, depth=0):
    r = rng.random()
    if r < 0.45:
        return rand_str(rng, 0, 20)
    if r < 0.75:
        return rand_str(rng, 50, 90)
    if r < 0.8:
        return rng.randint(-5, 10**6)
    if r < 0.85:
        return rng.choice([None, True, False, 1.5, -0.25])
    if depth < 2 and r < 0.93:
        return [rand_value(rng, depth + 1) for _ in range(rng.randint(0, 2))]
    if depth < 2:
        return {rand_str(rng, 1, 8) if rng.random() < 0.8 else rand_str(rng, 60, 90): rand_value(rng, depth + 1) for _ in range(rng.randint(0, 2))}
    return rand_str(rng, 0, 8)


def fuzz_hoist_cases(rng, n):
    cases = []
    for i in range(n):
        lines = []
        for _ in range(rng.randint(1, 2)):
            v = {f"k{j}": rand_value(rng) for j in range(rng.randint(1, 3))}
            lines.append(json.dumps(v, ensure_ascii=rng.random() < 0.15, separators=rng.choice([(", ", ": "), (",", ":")])))
        text = "\n".join(lines) + rng.choice(["", "\n", "\n\n"])
        if rng.random() < 0.08:
            text = rand_str(rng, 10, 90) + "\n" + text  # a non-JSON line
        c = hoist_case(f"fuzz {i}", text)
        assert c["flag"] or c["hoisted"] == text
        cases.append(c)
    return cases


# ---- pua ---------------------------------------------------------------------------------------------------------------
def pua_case(name, data):
    text, nbad = _pua(data)
    assert _unpua(text) == data
    return {"name": name, "hex": data.hex(), "text": text, "nbad": nbad}


def unpua_case(name, text):
    try:
        r = {"hex": _unpua(text).hex()}
    except UnicodeEncodeError as e:
        r = {"error": type(e).__name__}
    return {"name": name, "text": text, "result": r}


VALID_CHARS = ["a", "Z", " ", "\n", "\x00", "\x7f", "é", "ß", "߿", "ࠀ", "日", "한", "퟿", "", "", "",
               "", "", "", "", "", "﻿", "�", "￿", "\U00010000", "\U0001f600", "\U0010ffff"]


def rand_bytes(rng):
    out = bytearray()
    for _ in range(rng.randint(0, 24)):
        r = rng.random()
        if r < 0.3:
            out += rng.choice(VALID_CHARS).encode("utf-8")
        elif r < 0.45:
            out += chr(rng.choice([rng.randint(0xE080, 0xE0FF)])).encode("utf-8")
        elif r < 0.7:
            out.append(rng.randint(0x80, 0xFF))
        elif r < 0.85:
            c = rng.choice(["é", "日", "\U0001f600", ""]).encode("utf-8")
            out += c[: rng.randint(1, len(c) - 1)]  # a truncated sequence
        elif r < 0.9:
            out += rng.choice([b"\xc0\x80", b"\xed\xa0\x80", b"\xf4\x90\x80\x80", b"\xe0\x80\x80", b"\xf0\x80\x80\x80", b"\xff\xfe", b"\xef\xbb\xbf"])
        else:
            out.append(rng.randint(0, 0x7F))
    return bytes(out)


def systematic_pua():
    """data regenerated by the test (same loops), and the sha256 of its _pua text (UTF-8) and its bad count"""
    specs = {
        "all pairs: [b1, b2, 0x41]": [bytes([a, b, 0x41]) for a in range(256) for b in range(256)],
        "triples: lead E0..F4 and edge leads, any b2, edge b3, 0x41": [
            bytes([a, b, c, 0x41])
            for a in (0xE0, 0xE1, 0xEC, 0xED, 0xEE, 0xEF, 0xF0, 0xF1, 0xF3, 0xF4, 0xF5)
            for b in range(256)
            for c in (0x00, 0x7F, 0x80, 0x82, 0x83, 0x8F, 0x90, 0x9F, 0xA0, 0xBF, 0xC0, 0xFF)
        ],
        "quads: F0..F4, b2, b3, b4, 0x41": [
            bytes([a, b, c, d, 0x41])
            for a in (0xF0, 0xF1, 0xF3, 0xF4, 0xF5, 0xF7, 0xF8, 0xFF)
            for b in (0x7F, 0x80, 0x8F, 0x90, 0xBF, 0xC0)
            for c in (0x7F, 0x80, 0xBF, 0xC0)
            for d in (0x7F, 0x80, 0xBF, 0xC0)
        ],
        "all of U+E000..U+E1FF as UTF-8, then the same cut after one byte": [
            c for i in range(0xE000, 0xE200) for c in (chr(i).encode("utf-8"), chr(i).encode("utf-8")[:1] + b"A")
        ],
    }
    out = []
    for name, pieces in specs.items():
        text, nbad = _pua(b"".join(pieces))
        # the pieces are joined with nothing between them: each ends in 0x41 or is a complete character, except the
        # last family, whose cut pieces end in 0x41 as well
        out.append({"name": name, "bytes": sum(map(len, pieces)), "text_sha256": hashlib.sha256(text.encode("utf-8")).hexdigest(), "nbad": nbad})
    return out


def pua_cases(rng):
    all256 = bytes(range(256))
    cases = [
        pua_case("empty", b""),
        pua_case("ascii", b"hello world\n"),
        pua_case("valid UTF-8 only", "café 日本語 \U0001f680".encode()),
        pua_case("one bad byte", b"ab\xffcd"),
        pua_case("bad byte at the start and end", b"\x80abc\xfe"),
        pua_case("every byte 0..255", all256),
        pua_case("every byte, reversed", all256[::-1]),
        pua_case("continuation bytes only", bytes(range(0x80, 0xC0))),
        pua_case("lead bytes only", bytes(range(0xC0, 0x100))),
        pua_case("truncated sequences at the end", b"abc\xe6\x97"),
        pua_case("truncated four-byte sequence", b"\xf0\x9f\x9a"),
        pua_case("overlong and surrogate encodings", b"\xc0\x80 \xe0\x80\x80 \xed\xa0\x80 \xf0\x80\x80\x80 \xf4\x90\x80\x80"),
        pua_case("BOM only", b"\xef\xbb\xbf"),
        pua_case("BOM, then a bad byte", b"\xef\xbb\xbf\xff\xef\xbb\xbf"),
        pua_case("bad byte, then BOM", b"\xff\xef\xbb\xbfx"),
        pua_case("U+E080 and U+E0FF as characters", "".encode()),
        pua_case("U+E07F, U+E100 stay as characters", "".encode()),
        pua_case("U+E080 next to bad bytes", b"\xee\x82\x80\xee\x82\x80\x80\xff"),
        pua_case("every U+E080..U+E0FF", "".join(chr(i) for i in range(0xE080, 0xE100)).encode()),
        pua_case("every U+E080..U+E0FF, with a bad byte between", b"\x80".join(chr(i).encode() for i in range(0xE080, 0xE100))),
        pua_case("PUA text already (U+E180..): not special", "".encode() + b"\x80"),
        pua_case("a truncated U+E080 then more", b"\xee\x82" + b"\xee\x82\x80"),
        pua_case("astral and bad", "\U0010ffff\U00010000".encode() + b"\xf4\x90"),
    ]
    for i in range(300):
        cases.append(pua_case(f"fuzz {i}", rand_bytes(rng)))
    return cases


def unpua_cases():
    return [
        unpua_case("empty", ""),
        unpua_case("ascii", "plain"),
        unpua_case("valid text, no PUA", "café 日本 \U0001f680"),
        unpua_case("PUA bytes", "ab"),
        unpua_case("U+E07F and U+E100 are characters", ""),
        unpua_case("the PUA text of the three UTF-8 bytes of U+E080", "\ue0ee\ue082\ue080"),
        unpua_case("astral next to PUA", "\U0001f680\U0010ffff"),
        unpua_case("lone surrogate DC80 is the byte 0x80 (surrogateescape)", "a\udc80b"),
        unpua_case("lone surrogates DCFF and DC80 around PUA", "\udcff\udc80"),
        unpua_case("lone surrogate DC7F is an error", "a\udc7fb"),
        unpua_case("lone surrogate D800 is an error", "a\ud800b"),
        unpua_case("lone surrogate DD00 is an error", "\udd00"),
        unpua_case("lone surrogate DFFF is an error", "\udfff"),
        unpua_case("lone high surrogate before a PUA char is an error", "\ud800"),
        unpua_case("lone high surrogate at the end is an error", "x\udbff"),
    ]


def dump(name, doc):
    path = os.path.join(OUT, name)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))  # ensure_ascii: lone surrogates survive
        f.write("\n")
    return path, os.path.getsize(path)


def main():
    os.makedirs(OUT, exist_ok=True)
    rng = random.Random(20261216)
    hc = hoist_cases() + fuzz_hoist_cases(rng, 70)
    flagged = sum(1 for c in hc if c.get("flag"))
    assert flagged >= 60, flagged
    for c in hc:
        if "text" in c:
            assert no_adjacent_lone_surrogates(c["text"]) and no_adjacent_lone_surrogates(c["hoisted"])
    p1, s1 = dump("hoist_cases.json", {"python": sys.version.split()[0], "t": 64, "cases": hc})
    pc = pua_cases(rng)
    for c in pc:
        assert no_adjacent_lone_surrogates(c["text"])
    p2, s2 = dump("pua_cases.json", {"python": sys.version.split()[0], "pua": pc, "unpua": unpua_cases(), "systematic": systematic_pua()})
    print(f"{len(hc)} hoist cases ({flagged} hoisted) -> {p1} ({s1} bytes)")
    print(f"{len(pc)} pua cases -> {p2} ({s2} bytes)")


if __name__ == "__main__":
    main()
