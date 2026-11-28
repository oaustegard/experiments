import json, re, sys
SRC = sys.argv[1]   # path to a Claude Code session transcript (.jsonl); chunks.json is written next to this script
CHUNK_CHARS = 18000   # ~6k tokens at 3 chars/token
CLIP_RESULT, CLIP_INPUT = 1200, 600

def clip(s, n): return s if len(s) <= n else s[:n] + f"...[clipped {len(s)-n} chars]"

def render(rec, idx):
    msg = rec.get("message", {}); role = rec.get("type")
    c = msg.get("content") if isinstance(msg, dict) else None
    parts = []
    if isinstance(c, str): parts.append(c)
    elif isinstance(c, list):
        for b in c:
            if not isinstance(b, dict): continue
            t = b.get("type")
            if t == "text": parts.append(b.get("text", ""))
            elif t == "tool_use": parts.append(f"[tool_use {b.get('name')}] " + clip(json.dumps(b.get("input", {}), ensure_ascii=False), CLIP_INPUT))
            elif t == "tool_result":
                r = b.get("content"); r = r if isinstance(r, str) else json.dumps(r, ensure_ascii=False)
                parts.append("[tool_result] " + clip(r, CLIP_RESULT))
    text = "\n".join(p for p in parts if p).strip()
    return f"### turn {idx} ({role})\n{text}\n" if text else None

turns = []
for line in open(SRC, encoding="utf-8", errors="replace"):
    try: rec = json.loads(line)
    except Exception: continue
    if rec.get("type") in ("user", "assistant"):
        r = render(rec, len(turns))
        if r: turns.append(r)

chunks, cur, size, start = [], [], 0, 0
for i, t in enumerate(turns):
    if size + len(t) > CHUNK_CHARS and cur:
        chunks.append({"first_turn": start, "last_turn": i - 1, "text": "".join(cur)})
        cur, size, start = [], 0, i
    cur.append(t); size += len(t)
if cur: chunks.append({"first_turn": start, "last_turn": len(turns) - 1, "text": "".join(cur)})
HERE = __import__("pathlib").Path(__file__).resolve().parent
if "--chunks-out" in sys.argv:   # snapshot only: write the chunks to the named file and stop (does not touch questions.json)
    out = sys.argv[sys.argv.index("--chunks-out") + 1]
    json.dump(chunks, open(HERE / out, "w"))
    tot = sum(len(c["text"]) for c in chunks)
    print(f"snapshot {out}: turns={len(turns)} chunks={len(chunks)} total_chars={tot} ~tokens={tot//3}")
    sys.exit(0)
json.dump(chunks, open(HERE / "chunks.json", "w"))
tot = sum(len(c["text"]) for c in chunks)
print(f"turns={len(turns)} chunks={len(chunks)} total_chars={tot} ~tokens={tot//3} max_chunk_chars={max(len(c['text']) for c in chunks)}")

# Candidate questions: (id, question, regex that must appear in the transcript text as ground truth)
Q = [
 ("q01","How many XCTest tests does the csvstat suite contain?", r"41 (XCTest )?tests"),
 ("q02","Which mutant crashed the test binary and was misreported as SURVIVED by the mutation script?", r"M08"),
 ("q03","Why did CRLF input make the first csvstat draft find no numeric columns?", r"\"\\\\r\\\\n\" is (a )?single Character|treats \"\\\\r\\\\n\" as one Character|single Character"),
 ("q04","Which shell startup file ended up with an export glued onto the end of a source line?", r"\.zshrc"),
 ("q05","Why did mutant M09 survive the first mutation run?", r"mean and median were both 2\.5"),
 ("q06","What standard deviation does csvstat print for the age column of sample.csv?", r"8\.631"),
 ("q07","What standard deviation does csvstat print for the salary column of sample.csv?", r"11860\.298"),
 ("q08","What aggregate decode speed (tok/s) did the 64-lane sweep reach?", r"\b827\b"),
 ("q09","How many of 16 thinking-low samples fully passed with the new prompt at a 4000-token cap?", r"12 passed everything|12/16|12 of 16"),
 ("q10","Which tool compiled the AppleScript into the Finder app?", r"osacompile"),
 ("q11","What name does the installed Finder app have?", r"CSV Stats"),
 ("q12","What was the original default max_tokens in the batch MCP server before it was changed?", r"DEFAULT_MAX_TOKENS = 512|from 512"),
 ("q13","What new default max_tokens applies when thinking is on?", r"6000"),
 ("q14","What blocked swiftc in the sandbox when compiling the benchmark candidates?", r"module cache|ModuleCache"),
 ("q15","What exit code does csvstat return for a CSV parse error?", r"\| 2 \| CSV parse error|parse error exit 2|exit 2"),
 ("q16","What was the final mutation score after the two test-gap fixes?", r"11/11"),
 ("q17","What GPU utilization reading made the benchmark get stopped the first time?", r"100% utilization|at 100%"),
 ("q18","Which model option did the user switch the session to with /model?", r"claude-sonnet-5-5"),
]
full = "\n".join(c["text"] for c in chunks)
ok = []
for qid, q, rx in Q:
    hits = [i for i, c in enumerate(chunks) if re.search(rx, c["text"])]
    status = "OK" if hits else "NOT FOUND"
    print(f"{qid} {status:9s} chunks={hits[:8]}{'...' if len(hits)>8 else ''}  {q[:70]}")
    if hits: ok.append({"id": qid, "question": q, "must_match": rx, "evidence_chunks": hits})
json.dump(ok, open(HERE / "questions.json", "w"), indent=1)
print("verified questions:", len(ok), "of", len(Q))
