"""Write test/codec/vectors/json_escape_table.json: every code point whose `json.dumps(ch, ensure_ascii=False)` is not the
character itself between the quotes, with its escape. Surrogates are not in the table: Python writes a lone one raw (asserted
here), JSON.stringify writes `\\udXXX`; the decoded text unhoist works on never holds one (detokenisation is strict
UTF-8), and hoist.js `dumps` still matches Python on them.

hoist.py `unhoist` re-escapes with json.dumps(v, ensure_ascii=False) (hoist.py:92); web/codec/hoist.js uses
JSON.stringify. test/codec/hoist.test.mjs walks every code point 0..0x10FFFF outside the surrogates and checks that
JSON.stringify gives the character itself, or this table's escape.

    python3 test/codec/gen_json_escape.py
"""
import json
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "vectors", "json_escape_table.json")


def main():
    escapes = []
    for cp in range(0x110000):
        if 0xD800 <= cp <= 0xDFFF:
            # Python writes a lone surrogate raw; hoist.js `dumps` undoes JSON.stringify's \\udXXX to match
            assert json.dumps(chr(cp), ensure_ascii=False) == '"' + chr(cp) + '"'
            continue
        s = json.dumps(chr(cp), ensure_ascii=False)
        assert s[0] == s[-1] == '"'
        if s[1:-1] != chr(cp):
            escapes.append([cp, s[1:-1]])
    doc = {
        "python": ".".join(map(str, sys.version_info[:3])),
        "note": "code points (not surrogates) whose json.dumps(ch, ensure_ascii=False) differs from the character itself",
        "surrogates": "raw: json.dumps(chr(0xD800..0xDFFF), ensure_ascii=False) is the lone surrogate itself between quotes",
        "escapes": escapes,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=0)
        f.write("\n")
    print(f"{len(escapes)} escapes -> {OUT}")


if __name__ == "__main__":
    main()
