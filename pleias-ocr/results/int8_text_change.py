"""How much of each benchmark page's markdown the int8 weights change, against the fp32 weights.

    python3 results/int8_text_change.py OUT/fp32 OUT/int8fold > results/int8_text_change.json

Both folders are what run/opb_eval.py pages wrote. overlap: words the two texts share, order ignored, as
2 * shared / (words in one + words in the other); 1 is the same words.
"""
import json
import sys
from collections import Counter
from pathlib import Path

a, b = map(Path, sys.argv[1:3])
pages, same = {}, 0
for f in sorted(a.glob("*.json")):
    x, y = (json.loads((d / f.name).read_text())["markdown"] for d in (a, b))
    p, q = x.split(), y.split()
    same += x == y
    shared = sum((Counter(p) & Counter(q)).values())
    pages[f.stem] = [round(2 * shared / (len(p) + len(q)), 4) if p or q else 1.0, len(p), len(q)]
v = sorted(r[0] for r in pages.values())
print(json.dumps({"pages_read": len(v), "identical_markdown": same, "median_overlap": v[len(v) // 2],
                  **{f"overlap_below_{int(t * 100)}pct": sum(o < t for o in v) for t in (.95, .9, .8, .5)},
                  "pages": pages}, indent=0))
