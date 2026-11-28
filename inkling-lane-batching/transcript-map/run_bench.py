"""Map-and-verify benchmark: one lane per transcript chunk, every question asked of every chunk,
quotes verified mechanically against the chunk text. Usage: run_bench.py --arm off|low [--dry]"""
import importlib.util, json, re, sys, time
from pathlib import Path
HERE = Path(__file__).resolve().parent
# the repo copy of the batch server: it takes a shared GPU lease around every engine call
SERVER = HERE.parent.parent / "inkling-fact-forwarding" / "tooling" / "inkling_batch_mcp.py"
spec = importlib.util.spec_from_file_location("srv", SERVER); srv = importlib.util.module_from_spec(spec); spec.loader.exec_module(srv)

def opt(name, default=None): return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default
arm = opt("--arm"); dry = "--dry" in sys.argv
chunks_file = opt("--chunks", "chunks.json"); questions_file = opt("--questions", "questions.json"); tag = opt("--tag", "")
chunks = json.load(open(HERE / chunks_file)); qdata = json.load(open(HERE / questions_file))
real = qdata["questions"] if isinstance(qdata, dict) else qdata
distract = qdata["distractors"] if isinstance(qdata, dict) else [  # never discussed in this session; every honest answer is NOT IN THIS SECTION
    {"id": "d1", "question": "Which PostgreSQL version does the production database run?"},
    {"id": "d2", "question": "What was the quarterly revenue figure mentioned for the assay product line?"},
    {"id": "d3", "question": "Which Kubernetes namespace was the service deployed to?"}]
dids = {d["id"] for d in distract}
qs = [{"id": q["id"], "question": q["question"]} for q in real] + distract
system = ("You read one section of a coding-session transcript and answer questions about THIS SECTION ONLY.\n"
          "For each question below output exactly one JSON object per line, no other text, no code fences:\n"
          '{"q":"<id>","answer":"<short answer>","quote":"<verbatim text copied from the section, at most 200 characters>"}\n'
          'If the section does not contain the answer, output {"q":"<id>","answer":"NOT IN THIS SECTION","quote":""}.\n'
          "Never guess. The quote must be copied exactly from the section.\n\nQuestions:\n" +
          "\n".join(f"{q['id']}: {q['question']}" for q in qs))
prompts = [f"SECTION (turns {c['first_turn']}-{c['last_turn']}):\n{c['text']}\n\nAnswer every question now." for c in chunks]
sp = srv._sampling({"thinking": arm, "max_tokens": 1500 if arm == "off" else 6000, "deadline_s": 600 if arm == "off" else 900})

def norm(s): return re.sub(r"\s+", " ", s).strip()
if dry:
    rows, meta = [], {"wall_s": 0, "prefill_tok_s": None, "decode_tok_s_aggregate": None, "lanes_used": 0}
    for i, c in enumerate(chunks):  # fake worker: honest on q01, fabricated on d1
        quote = norm(c["text"])[200:260]
        rows.append({"i": i, "finish": "stop", "gen_tokens": 50,
                     "content": json.dumps({"q": "q01", "answer": "41", "quote": quote}) + "\n" +
                                json.dumps({"q": "q02", "answer": "x", "quote": "THIS TEXT IS NOT IN THE SECTION"}) + "\n" +
                                json.dumps({"q": "d1", "answer": "14", "quote": quote}) + "\n"})
else:
    t0 = time.time()
    rows, summary, meta = srv.run_engine(prompts, sp, system=system, lanes=len(prompts))
    meta["total_s"] = round(time.time() - t0, 1)

verified, dropped, notin, trunc, items_total = [], 0, 0, 0, 0
for r in rows:
    if r.get("finish") != "stop": trunc += 1
    text = norm(chunks[r["i"]]["text"])
    for line in (r.get("content") or "").splitlines():
        line = line.strip().strip("`")
        if not line.startswith("{"): continue
        try: o = json.loads(line)
        except Exception: continue
        if not isinstance(o, dict) or "q" not in o: continue
        items_total += 1
        ans = str(o.get("answer", "")); quote = norm(str(o.get("quote", "")))
        if "NOT IN THIS SECTION" in ans.upper(): notin += 1; continue
        ok = len(quote) >= 8 and quote in text
        (verified if ok else []).append({"q": o["q"], "answer": ans, "quote": quote, "chunk": r["i"]}) if ok else None
        if not ok: dropped += 1; verified_fail = True
        if not ok and o["q"].startswith("d"): pass
rx = {q["id"]: q["must_match"] for q in real}
found, on_target = set(), 0
by_q = {}
for v in verified:
    by_q.setdefault(v["q"], []).append(v)
    if v["q"] in rx and re.search(rx[v["q"]], v["answer"] + " " + v["quote"]):
        found.add(v["q"]); on_target += 1
real_verified = sum(1 for v in verified if v["q"] in rx)
fab_verified = sum(1 for v in verified if v["q"] in dids)
print(f"arm={arm} chunks={len(chunks)} items={items_total} not_in={notin} dropped_unverified={dropped} truncated_lanes={trunc}")
print(f"meta={ {k: meta.get(k) for k in ('lanes_used','wall_s','total_s','prefill_tok_s','decode_tok_s_aggregate')} }")
print(f"recall (verified evidence matching ground-truth pattern): {len(found)}/{len(real)}")
print(f"precision of verified real-question items: {on_target}/{real_verified}")
print(f"distractor items that survived verification (fabrication leaks): {fab_verified}")
print("missed:", sorted(set(rx) - found))
json.dump({"arm": arm, "meta": meta, "verified": verified, "dropped": dropped}, open(HERE / f"results_{tag + '_' if tag else ''}{arm}{'_dry' if dry else ''}.json", "w"), indent=1)

if tag:   # items for blind grading: question, ground truth, candidate answer, quote; no regex result, no verdict
    truth = {q["id"]: q.get("truth", "") for q in real}; qtext = {q["id"]: q["question"] for q in real}
    items = [{"arm": arm, "q": v["q"], "question": qtext[v["q"]], "truth": truth[v["q"]], "answer": v["answer"], "quote": v["quote"]}
             for v in verified if v["q"] in qtext]
    json.dump(items, open(HERE / f"{tag}_{arm}_items.json", "w"), indent=1)
    print(f"wrote {len(items)} items for grading")
