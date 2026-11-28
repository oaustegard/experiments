"""Second-pass relevance check on the verified items from run_bench.py, scored against hand labels.
Each item becomes one tiny prompt (question, candidate answer, quote); a lane answers YES/NO.
Usage: verify_items.py --mode off|low
Needs results_off.json and results_low.json from run_bench.py on the same transcript: the hand labels (WRONG) are positions
in those two runs' item lists, so they are valid only for them. The prompt was written after seeing the failures it targets."""
import importlib.util, json, re, subprocess, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
SERVER = HERE.parent.parent / "inkling-fact-forwarding" / "tooling" / "inkling_batch_mcp.py"
spec = importlib.util.spec_from_file_location("srv", SERVER); srv = importlib.util.module_from_spec(spec); spec.loader.exec_module(srv)
mode = sys.argv[sys.argv.index("--mode") + 1]
qs = {q["id"]: q for q in json.load(open(HERE / "questions.json"))}
WRONG = {"off": {2,5,6,9,10,11,12,13,14,15,16,17,18,19,20,21,23}, "low": {2,8,10,11,13,14}}   # hand-graded off-target items, by order
items = []
for arm in ("off", "low"):
    n = 0
    for it in json.load(open(HERE / f"results_{arm}.json"))["verified"]:
        if it["q"] not in qs: continue
        if re.search(qs[it["q"]]["must_match"], it["answer"] + " " + it["quote"]): label = 1     # on-target items: all distinct answers were checked by hand
        else:
            n += 1; label = 0 if n in WRONG[arm] else 1
        items.append({"arm": arm, **it, "label": label})
system = "You check whether a quote answers a question. Reply with exactly one word: YES or NO."
def prompt(it):
    return (f"Question: {qs[it['q']]['question']}\nCandidate answer: {it['answer']}\nQuote from the transcript: {it['quote']}\n\n"
            "Does the quote, as written, state the answer to this exact question, about the same thing measured or done at the moment the question asks about? "
            "A related number, an estimate in place of a measurement, or a different occasion counts as NO. Reply YES or NO.")
def gpu():
    out = subprocess.run("ioreg -r -d 1 -w0 -c IOAccelerator | grep -o '\"Device Utilization %\"=[0-9]*'", shell=True, capture_output=True, text=True).stdout
    return int(out.split("=")[1]) if "=" in out else -1
g = gpu()
if g > 11: sys.exit(f"GPU busy ({g}%), not running")
sp = srv._sampling({"thinking": mode, "max_tokens": 16 if mode == "off" else 4000, "deadline_s": 900, "temperature": 0.7})
t0 = time.time()
rows, summary, meta = srv.run_engine([prompt(i) for i in items], sp, system=system, lanes=64)
wall = round(time.time() - t0, 1)
for r in rows:
    txt = (r.get("content") or "").strip().upper()
    items[r["i"]]["verdict"] = "YES" if txt.startswith("YES") else "NO" if txt.startswith("NO") else "NONE"
res = {"mode": mode, "gpu_before": g, "wall_s": wall, "lanes": meta.get("lanes_used"), "gen_tokens": meta.get("gen_tokens"), "warnings": meta.get("warnings")}
for arm in ("off", "low", "both"):
    s = [i for i in items if arm == "both" or i["arm"] == arm]
    kept = [i for i in s if i["verdict"] == "YES"]
    cor = [i for i in s if i["label"]]; wr = [i for i in s if not i["label"]]
    qk = {}
    for i in kept: qk.setdefault(i["q"], []).append(i["label"])
    res[arm] = {"items": len(s), "correct": len(cor), "wrong": len(wr), "kept": len(kept),
                "kept_correct": sum(i["label"] for i in kept), "kept_wrong": sum(1 - i["label"] for i in kept),
                "precision_before_pct": round(100 * len(cor) / len(s), 1),
                "precision_after_pct": round(100 * sum(i["label"] for i in kept) / len(kept), 1) if kept else None,
                "correct_items_kept_pct": round(100 * sum(i["label"] for i in kept) / len(cor), 1),
                "wrong_items_rejected_pct": round(100 * sum(1 for i in wr if i["verdict"] != "YES") / len(wr), 1) if wr else None,
                "questions_with_a_correct_kept_item": sum(1 for q, l in qk.items() if any(l)),
                "questions_where_kept_items_include_a_wrong_one": sum(1 for q, l in qk.items() if not all(l)),
                "unparsed": sum(1 for i in s if i["verdict"] == "NONE")}
print(json.dumps(res, indent=1))
json.dump(res, open(HERE / f"verify_{mode}.json", "w"), indent=1)
