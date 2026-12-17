"""Score out/<split>.json: planted recall before and after the judge, flags on unmodified documents, cost."""
import json, sys
from collections import Counter
from pathlib import Path
HERE = Path(__file__).resolve().parent
split = sys.argv[1] if len(sys.argv) > 1 else "eval"
R = json.loads((HERE / "out" / f"{split}.json").read_text())["results"]
man = json.loads((HERE / "manifest.json").read_text())

def kept(c): return (c.get("verdict") or {}).get("verdict") == "conflict"

out = {"split": split, "documents": len({r["doc"] for r in R}), "cost_usd": round(sum(r["cost"] for r in R), 3)}
eff = Counter()
for r in R:
    eff.update(r.get("efforts_ran") or {})
out["model_calls_by_effort_ran"] = dict(eff)   # read back from each child's transcript; must be all "low"
for kind in ("drift", "flip"):
    rs = [r for r in R if r["variant"] == kind]
    out[kind] = {"planted": len(rs),
                 "extracted": sum(r["planted_extracted"] for r in rs),
                 "z3_found": sum(any(c.get("hits_planted") for c in r["conflicts"]) for r in rs),
                 "kept_by_judge": sum(any(c.get("hits_planted") and kept(c) for c in r["conflicts"]) for r in rs)}
orig = [r for r in R if r["variant"] == "original"]
out["originals"] = {
    "documents": len(orig),
    "z3_conflicts": sum(len(r["conflicts"]) for r in orig),
    "kept_flags": sum(kept(c) for r in orig for c in r["conflicts"]),
    "documents_cleared": sum(not any(kept(c) for c in r["conflicts"]) for r in orig),
    "verdicts": dict(Counter((c.get("verdict") or {}).get("verdict") for r in orig for c in r["conflicts"])),
    "self_conflicts": sum(r.get("self_conflicts", 0) for r in orig)}
out["unplanted_flags_on_mutants"] = sum(kept(c) and not c.get("hits_planted") for r in R if r["variant"] != "original"
                                        for c in r["conflicts"])
print(json.dumps(out, indent=1))
(HERE / "out" / f"score_{split}.json").write_text(json.dumps(out, indent=1))
if "--flags" in sys.argv:
    for r in orig:
        for c in r["conflicts"]:
            v = c.get("verdict") or {}
            print(f"\n## {r['doc']} [{c['kind']}] {v.get('verdict')}{' (overruled)' if v.get('overruled') else ''}")
            for s in c.get("statements", []):
                print(f"   {s['var']} {s['party']} {s.get('op') or ''} {s.get('value') or ''} {s.get('unit') or ''} {s.get('modality') or ''} {s.get('venue') or ''} | {s['quote'][:160]}")
            print("   judge:", (v.get("reason") or "")[:240], "| sep:", str(v.get("separating_quotes") or "")[:200])
