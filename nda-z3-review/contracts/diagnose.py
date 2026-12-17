"""Why a planted contradiction was missed, from cached extractions only (no model calls for documents already run)."""
import json, sys
from collections import Counter
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE)); sys.path.insert(0, str(HERE.parent))
import pipeline as P
from mutate import mutants
from schema import _norm

split = sys.argv[1] if len(sys.argv) > 1 else "eval"
R = json.loads((HERE / "out" / f"{split}.json").read_text())["results"]
man = json.loads((HERE / "manifest.json").read_text())
why = Counter(); rows = []
for slug, m in man.items():
    if m["split"] != split: continue
    t = (HERE / "docs" / f"{slug}.txt").read_text()
    for mu in mutants(t, seed=1 if split == "test" else 0):
        r = next(x for x in R if x["doc"] == slug and x["variant"] == mu["kind"] and x["planted"] == mu["planted"])
        if any(c.get("hits_planted") and (c.get("verdict") or {}).get("verdict") == "conflict" for c in r["conflicts"]):
            continue
        d = P.document(mu["text"])
        pk, ok = _norm(mu["planted"])[:80], _norm(mu["original"])[:80]
        ps = [s for s in d["statements"] if pk in _norm(s["sentence"])]
        os_ = [s for s in d["statements"] if ok in _norm(s["sentence"]) and s not in ps]
        if any(c.get("hits_planted") for c in r["conflicts"]):
            cause = "judge dismissed"
        elif not os_:
            cause = "original sentence: no statement"
        elif not ps:
            cause = "planted sentence: no statement"
        elif not {s["group"] for s in ps} & {s["group"] for s in os_}:
            cause = "different sentence groups"
        else:
            pv = {(s["var"], s["kind"]) for s in ps}; ov = {(s["var"], s["kind"]) for s in os_}
            if not pv & ov:
                cause = "same group, no shared variable"
            else:
                same = [(a, b) for a in ps for b in os_ if a["var"] == b["var"]]
                if all((a.get("condition") or a.get("exception")) != (b.get("condition") or b.get("exception")) for a, b in same):
                    cause = "shared variable, different qualifiers"
                else:
                    cause = "shared variable, values agree / no unsat"
        why[cause] += 1
        rows.append({"doc": slug, "kind": mu["kind"], "cause": cause, "planted": mu["planted"][:140],
                     "planted_stmts": [(s["var"], s.get("value"), s.get("modality"), s.get("condition", "")[:30], s.get("exception", "")[:30]) for s in ps],
                     "original_stmts": [(s["var"], s.get("value"), s.get("modality"), s.get("condition", "")[:30], s.get("exception", "")[:30]) for s in os_]})
print(dict(why))
for r in rows:
    print(f"\n[{r['cause']}] {r['doc']} {r['kind']}: {r['planted'][:110]}\n   P {r['planted_stmts'][:3]}\n   O {r['original_stmts'][:3]}")
