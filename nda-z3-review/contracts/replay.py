"""Z3 stage only, from cached extractions: planted recall before the judge and candidate counts on originals."""
import json, sys
from collections import Counter
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent))
import pipeline as P
from mutate import mutants
from schema import _norm
splits = sys.argv[1:] or ["dev", "eval"]
man = json.loads((HERE / "manifest.json").read_text())
for split in splits:
    found = Counter(); total = Counter(); orig = []; kinds = Counter()
    for slug, m in man.items():
        if m["split"] != split: continue
        t = (HERE / "docs" / f"{slug}.txt").read_text()
        d = P.document(t); cs = P.conflicts(d["statements"])
        orig.append((slug, len(cs))); kinds.update(c["kind"] for c in cs)
        for mu in mutants(t):
            d = P.document(mu["text"]); cs = P.conflicts(d["statements"]); st = {s["id"]: s for s in d["statements"]}
            pk = _norm(mu["planted"])[:80]
            total[mu["kind"]] += 1
            found[mu["kind"]] += any(any(pk in _norm(st[i]["sentence"]) for i in c["ids"]) for c in cs)
    print(split, "planted found by Z3:", dict(found), "of", dict(total))
    print("  originals: candidates for the judge", sum(n for _, n in orig), dict(kinds), [x for x in orig if x[1]])
