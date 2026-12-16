"""Which scripts Indra Tiny's recognizer can write: count meta.json's vocabulary by Unicode script
(first word of each character's Unicode name) and test for the scripts it lacks.
    python3 run/vocab_scripts.py web/models/meta.json > results/vocab_scripts.json"""
import json
import sys
import unicodedata
from collections import Counter

with open(sys.argv[1], encoding="utf-8") as f:
    chars = json.loads(json.load(f)["vocab"])["chars"]
cps = {c for tok in chars for c in tok}  # a few vocabulary entries are multi-codepoint clusters
count = Counter(unicodedata.name(c, "UNNAMED").split()[0] for c in cps)
probe = {"CJK": 0x4E00, "HIRAGANA": 0x3042, "HANGUL": 0xAC00, "THAI": 0x0E01, "ARABIC": 0x0627, "HEBREW": 0x05D0}
print(json.dumps({"chars": len(chars), "multi_codepoint_entries": sum(len(t) > 1 for t in chars), "by_first_name_word": dict(count.most_common(15)),
                  "has": {k: chr(v) in cps for k, v in probe.items()}}, indent=1))
