"""Run pipeline on docs of a split and their mutants; write out/<split>.json."""
import json, os, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import pipeline as P
from mutate import mutants
from schema import _norm, quote_in

split = sys.argv[1] if len(sys.argv) > 1 else "dev"
man = json.loads((HERE / "manifest.json").read_text())
jobs = []
for slug, m in man.items():
    if m["split"] != split: continue
    t = (HERE / "docs" / f"{slug}.txt").read_text()
    jobs.append({"doc": slug, "variant": "original", "text": t})
    for mu in mutants(t, seed=1 if split == "test" else 0):
        jobs.append({"doc": slug, "variant": mu["kind"], "text": mu["text"], "planted": mu["planted"], "original": mu["original"]})

t0 = time.time()
with ThreadPoolExecutor(8) as ex:              # model calls in threads; Z3 below on the main thread
    docs = list(ex.map(lambda j: P.document(j["text"]), jobs))
results = []
for j, d in zip(jobs, docs):
    st = {s["id"]: s for s in d["statements"]}
    cs = P.conflicts(d["statements"]); selfc = P.conflicts.self_conflicts
    with ThreadPoolExecutor(8) as ex:
        vs = list(ex.map(lambda c: P.judge(c, st, j["text"], j["doc"]), cs))
    for c, v in zip(cs, vs):
        c["verdict"] = v
        c["quotes"] = [st[i]["quote"] for i in c["ids"]]
        if j.get("planted"):
            c["hits_planted"] = any(_norm(j["planted"])[:80] in _norm(st[i].get("sentence") or st[i]["quote"]) for i in c["ids"])
        c["statements"] = [{k: st[i].get(k) for k in ("var", "kind", "party", "op", "value", "unit", "modality", "venue",
                            "exclusive", "condition", "exception", "quote")} for i in c["ids"]]
    cost = sum((m or {}).get("cost_usd") or 0 for m in d["metas"]) + sum((v.get("meta") or {}).get("cost_usd") or 0 for v in vs)
    metas = [m or {} for m in d["metas"]] + [v.get("meta") or {} for v in vs]
    efforts = {}
    for m in metas:
        efforts[str(m.get("effort_ran"))] = efforts.get(str(m.get("effort_ran")), 0) + 1
    results.append({**{k: j[k] for k in ("doc", "variant")}, "planted": j.get("planted"), "stats": d["stats"],
                    "n_statements": len(d["statements"]), "conflicts": cs, "self_conflicts": selfc, "cost": cost, "efforts_ran": efforts,
                    "planted_extracted": bool(j.get("planted")) and any(_norm(j["planted"])[:80] in _norm(s.get("sentence") or "") for s in d["statements"])})
    print(j["doc"], j["variant"], d["stats"]["kept"], "stmts", len(cs), "conflicts",
          sum(c["verdict"].get("verdict") == "conflict" for c in cs), "kept", flush=True)
(HERE / "out").mkdir(exist_ok=True)
(HERE / "out" / f"{split}.json").write_text(json.dumps({"elapsed": time.time() - t0, "results": results}, indent=1))
