"""Python's Unicode answers for every code point (surrogates left out), as web/uprops.js reads them.

Output: {"flags": {char: bits}, "combining": {char: canonical combining class} for every char with a non-zero class}.
Only characters with non-zero bits are listed in "flags"; a missing character has bits 0.
Bits as in uprops.js: 1 isalpha, 2 isdigit, 4 isupper, 8 islower, 16 isspace, 32 bidi R/AL,
64 bidi L, 128 bidi EN/AN, 256 category Mn/Me, 512 category Mc, 1024 category Lo,
2048 east-asian wide (W/F), 4096 category P*, 8192 category S*, 16384 name starts with LATIN,
32768 isalnum, 65536 category Lt (titlecase; str.isupper refuses it).

web/uexc.json is made from this output: the characters where web/uprops.js's regex
approximation disagrees with these bits, in the same {"flags", "combining"} shape. The comparison
that writes it runs over every code point and checks only bits 1, 2, 4, 8, 16, 32768 and 65536.

    python3 run/unicode_props.py > props.json      (Python 3.13: unicodedata 15.1.0)
"""
import json
import sys
import unicodedata

out = {}
comb = {}
for cp in range(0x110000):
    if 0xD800 <= cp <= 0xDFFF:
        continue
    c = chr(cp)
    b = unicodedata.bidirectional(c)
    cat = unicodedata.category(c)
    f = (c.isalpha() * 1 | c.isdigit() * 2 | c.isupper() * 4 | c.islower() * 8 | c.isspace() * 16
         | (b in ("R", "AL")) * 32 | (b == "L") * 64 | (b in ("EN", "AN")) * 128
         | (cat in ("Mn", "Me")) * 256 | (cat == "Mc") * 512 | (cat == "Lo") * 1024
         | (unicodedata.east_asian_width(c) in "WF") * 2048 | (cat[0] == "P") * 4096
         | (cat[0] == "S") * 8192 | unicodedata.name(c, "").startswith("LATIN") * 16384
         | c.isalnum() * 32768 | (cat == "Lt") * 65536)
    if f:
        out[c] = f
    if unicodedata.combining(c):
        comb[c] = unicodedata.combining(c)
json.dump({"flags": out, "combining": comb}, sys.stdout, ensure_ascii=False, separators=(",", ":"))
