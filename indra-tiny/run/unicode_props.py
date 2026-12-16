"""Python's Unicode answers for every character the tiny pipeline can see (the recognizer's
vocabulary, plus the NFKC and lower-case forms that table_rel.word_ids reads), where
web/uprops.js's regex approximation gives another answer: web/models/uexc.json, {char: flags}.
Bits as in uprops.js: 1 isalpha, 2 isdigit, 4 isupper, 8 islower, 16 isspace, 32 bidi R/AL,
64 bidi L, 128 bidi EN/AN, 256 Mn/Me, 512 Mc, 1024 Lo, 2048 east-asian wide, 4096 category P*,
8192 category S*, 16384 name starts with LATIN.
    python3 run/unicode_props.py web/models/meta.json > /tmp/props.json
    node run/unicode_exceptions.mjs /tmp/props.json web/models/uexc.json"""
import json
import sys
import unicodedata

with open(sys.argv[1], encoding="utf-8") as f:
    meta = json.load(f)
chars = set()
for t in json.loads(meta["vocab"])["chars"]:
    chars.update(t)
for c in list(chars):
    chars.update(unicodedata.normalize("NFKC", c).lower())
    chars.update(c.lower())
out = {}
for c in sorted(chars):
    b = unicodedata.bidirectional(c)
    cat = unicodedata.category(c)
    out[c] = (c.isalpha() * 1 | c.isdigit() * 2 | c.isupper() * 4 | c.islower() * 8 | c.isspace() * 16
              | (b in ("R", "AL")) * 32 | (b == "L") * 64 | (b in ("EN", "AN")) * 128
              | (cat in ("Mn", "Me")) * 256 | (cat == "Mc") * 512 | (cat == "Lo") * 1024
              | (unicodedata.east_asian_width(c) in "WF") * 2048 | (cat[0] == "P") * 4096
              | (cat[0] == "S") * 8192 | unicodedata.name(c, "").startswith("LATIN") * 16384)
json.dump(out, sys.stdout, ensure_ascii=False, separators=(",", ":"))
