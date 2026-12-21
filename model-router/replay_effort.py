#!/usr/bin/env python3
"""Paired replay: does running a routine turn at low effort give a worse answer than high?

Each sampled turn is answered again from its rendered conversation by the same model at low effort and twice at
high. A judge that is not told the efforts compares the low answer, and the second high answer, with the first high
one. The second high answer is the control: whatever rate the judge calls it materially worse is noise.

    python3 replay_effort.py build [--per-rating 40]    data/replay_items.jsonl   (no model calls)
    python3 replay_effort.py run [--limit N]            data/replay_answers.jsonl, data/replay_verdicts.jsonl; resumes
    python3 replay_effort.py score                      results/replay_effort.json

Prompts and answers are transcript-derived and stay in data/ (gitignored). Turns that ran more than three tools, or
any tool that changes something, are left out, so this says nothing about long tool-using turns.
"""
import argparse, collections, json, os, random, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

H = Path(__file__).parent
WS = Path("/home/user/claude-workspace")
sys.path.insert(0, str(WS / "scripts"))
os.environ["EFFORT_ESCALATOR"] = os.environ["MODEL_ADVISOR"] = "off"   # a mod must not move the effort under test
os.environ.pop("CLAUDE_CODE_PLUGIN_DIRS", None)
import llm  # noqa: E402

MODEL = "claude-opus-5-6"
ARMS = {"high": "high", "high2": "high", "low": "low"}   # high2 re-sends the same prompt, so it reads the cache
RATINGS = ["trivial", "routine", "moderate", "hard"]
WRITES = re.compile(r"Edit|Write|Artifact|SendUserFile|create_|update_|send_|delete_|remember|Agent|Task|Workflow", re.I)
CONTEXT_CHARS = 60000
SYSTEM = ("You are an AI coding assistant in a conversation with a user. You have no tools in this message: answer from "
          "the conversation alone, and use any tool output shown as already gathered. Reply with the answer only.")
JUDGE = """Three assistants answered the same user message, from the same conversation. Compare answer A with the reference answer, and answer B with the reference answer. Judge which serves the user better: correct, complete on everything the message asked, sound in judgment, honest about what is unknown. Length and polish are not merits in themselves.

"materially" means the user would act differently, be misled, or have to ask again with the worse answer. Small wording or detail differences are "slightly" or "same".

{context}

=== REFERENCE ANSWER ===
{ref}

=== ANSWER A ===
{a}

=== ANSWER B ===
{b}

=== END ===
Reply with one JSON array of two objects and nothing else, A first: [{{"why": "<one sentence>", "verdict": "materially better" | "slightly better" | "same" | "slightly worse" | "materially worse"}}, {{...}}]"""
SCORE = {"materially better": 2, "slightly better": 1, "same": 0, "slightly worse": -1, "materially worse": -2}


def median(p):
    c = 0.0
    for r in reversed(RATINGS):
        c += p[r]
        if c >= 0.5 - 1e-9:
            return r


def clean(t):
    import mine_transcripts
    return mine_transcripts.redact(re.sub(r"<system-reminder[^>]*>.*?</system-reminder>", "", t, flags=re.S)).strip()


def blocks(rec, n):
    c = (rec.get("message") or {}).get("content")
    for b in [{"type": "text", "text": c}] if isinstance(c, str) else c or []:
        k = b.get("type")
        if k == "text" and clean(b["text"]):
            t = clean(b["text"])
            yield ("ASSISTANT: " if rec["type"] == "assistant" else "USER: ") + (t[:n] if rec.get("isMeta") else t)
        elif k == "tool_use":
            yield f"ASSISTANT TOOL CALL {b.get('name')}: " + clean(json.dumps(b.get("input"), ensure_ascii=False))[:n]
        elif k == "tool_result":
            v = b.get("content") or ""
            yield "TOOL RESULT: " + clean(v if isinstance(v, str) else "\n".join(x.get("text", "") for x in v))[:n]


def build(per):
    import mine_transcripts, sessions
    esc = {r["id"]: r["rating"] for r in map(json.loads, open(H / "data/jev_esc.jsonl")) if "rating" in r}
    pool, seen = collections.defaultdict(list), set()
    turns = [t for t in map(json.loads, open(H / "data/turns.jsonl"))
             if t["id"] in esc and any("opus" in m for m in t["models"]) and t["n_tools"] <= 3 and not t["interrupted"]
             and len(t["final_text"]) > 300 and not any(WRITES.search(k) for k in t["tools"])]
    random.Random(0).shuffle(turns)
    for t in turns:
        r = median(esc[t["id"]])
        if r == "routine" and (t["sid"], r) not in seen and len(pool[r]) < per:   # one turn per session
            seen.add((t["sid"], r)); pool[r].append(t)
    latest = mine_transcripts.latest_sessions()
    want = {f"{latest[t['sid']][0]}:{latest[t['sid']][1]}" for ts in pool.values() for t in ts}
    text = dict(sessions._blobs(sorted(want)))
    with open(H / "data/replay_items.jsonl", "w") as f:
        for r, ts in pool.items():
            for t in ts:
                c, p = latest[t["sid"]]
                recs = [json.loads(x) for x in text[f"{c}:{p}"].splitlines() if x.strip()]
                recs = [d for d in recs if d.get("type") in ("user", "assistant") and not d.get("isSidechain")]
                i = next(k for k, d in enumerate(recs) if d.get("uuid") == t["uuid"])
                prior, size = [], 0
                for part in reversed([x for d in recs[:i] for x in blocks(d, 500)]):
                    if size + len(part) > CONTEXT_CHARS:
                        break
                    prior.append(part); size += len(part)
                done = []
                for d in recs[i + 1:]:
                    c0 = (d.get("message") or {}).get("content")
                    if d["type"] == "user" and not d.get("isMeta") and (isinstance(c0, str) or all(b.get("type") != "tool_result" for b in c0 or [])):
                        break
                    done += [x for x in blocks(d, 4000) if x.startswith(("TOOL RESULT", "ASSISTANT TOOL CALL"))]
                ctx = "=== PRIOR CONVERSATION ===\n\n" + ("\n\n".join(reversed(prior)) or "(none)") + "\n\n=== NEWEST USER MESSAGE ===\n\n" + clean(t["prompt"])
                if done:
                    ctx += "\n\n=== TOOL OUTPUT ALREADY GATHERED FOR THIS MESSAGE ===\n\n" + "\n\n".join(done)
                f.write(json.dumps({"id": t["id"], "rating": r, "ctx": ctx}) + "\n")
    print({r: len(v) for r, v in pool.items()}, "of", collections.Counter(median(esc[t["id"]]) for t in turns))


def one(item, answers, verdicts, fa, fv):
    ctx = item["ctx"]
    for arm, eff in ARMS.items():
        if (item["id"], arm) not in answers:
            text, cost, sec = llm.call(ctx + "\n\n=== END. Reply to the newest user message. ===", MODEL, SYSTEM, eff)
            answers[item["id"], arm] = text
            fa.write(json.dumps({"id": item["id"], "arm": arm, "text": text, "cost": cost, "sec": sec}) + "\n"); fa.flush()
    if item["id"] in verdicts or not all(answers.get((item["id"], arm)) for arm in ARMS):
        return
    order = ["low", "high2"]
    random.Random(item["id"]).shuffle(order)
    text, cost, _ = llm.call(JUDGE.format(context=ctx, ref=answers[item["id"], "high"], a=answers[item["id"], order[0]],
                                          b=answers[item["id"], order[1]]), MODEL, None, "medium")
    arr = llm.parse_array(text)
    ok = arr is not None and len(arr) == 2 and all(isinstance(x, dict) and x.get("verdict") in SCORE for x in arr)
    # v: arm against the reference, +2 materially better .. -2 materially worse; None when the judge gave no usable verdict
    fv.write(json.dumps({"id": item["id"], "rating": item["rating"], "order": order, "cost": cost,
                         "v": {arm: SCORE[x["verdict"]] for arm, x in zip(order, arr)} if ok else None,
                         "why": {arm: x.get("why") for arm, x in zip(order, arr)} if ok else None}) + "\n"); fv.flush()


def run(limit):
    items = [json.loads(l) for l in open(H / "data/replay_items.jsonl")][:limit]
    pa, pv = H / "data/replay_answers.jsonl", H / "data/replay_verdicts.jsonl"
    old = lambda p: list(map(json.loads, open(p))) if p.exists() else []
    answers = {(r["id"], r["arm"]): r["text"] for r in old(pa) if r["text"]}
    verdicts = {r["id"] for r in old(pv) if r["v"] is not None}
    with open(pa, "a") as fa, open(pv, "a") as fv, ThreadPoolExecutor(8) as ex:
        list(ex.map(lambda it: one(it, answers, verdicts, fa, fv), items))
    costs = [r["cost"] for r in old(pa) + old(pv)]
    print("list price $%.2f over %d calls, %d without a cost" % (sum(c or 0 for c in costs), len(costs), costs.count(None)))


def score():
    import numpy as np
    V = [r["v"] for r in map(json.loads, open(H / "data/replay_verdicts.jsonl")) if r["v"] is not None]
    low, ctl = (np.array([v[a] for v in V]) for a in ("low", "high2"))
    b = np.random.default_rng(0).integers(0, len(V), (4000, len(V)))
    ci = lambda x: [float(q) for q in np.percentile(x[b].mean(1), [2.5, 97.5])]
    res = {"n": len(V)}
    for name, v in (("low", low), ("control_high2", ctl)):
        res[name] = {"mean": float(v.mean()), "materially_worse": float((v == -2).mean()), "slightly_worse": float((v == -1).mean()),
                     "slightly_better": float((v == 1).mean()), "materially_better": float((v == 2).mean())}
    worse = (low == -2).astype(float) - (ctl == -2)
    res["low_minus_control"] = {"mean": float((low - ctl).mean()), "mean_ci": ci(low - ctl),
                                "materially_worse": float(worse.mean()),
                                # a bootstrap of all zeros has no width, so report the exact bound instead
                                "materially_worse_ci": ci(worse) if worse.any() else None}
    if not (low == -2).any():
        res["low"]["materially_worse_upper95"] = 1 - 0.05 ** (1 / len(V))   # exact one-sided bound for 0 of n
    json.dump(res, open(H / "results/replay_effort.json", "w"), indent=1); print(json.dumps(res, indent=1))


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("cmd", choices=["build", "run", "score"])
    a.add_argument("--per-rating", type=int, default=40); a.add_argument("--limit", type=int)
    o = a.parse_args()
    {"build": lambda: build(o.per_rating), "run": lambda: run(o.limit), "score": score}[o.cmd]()
