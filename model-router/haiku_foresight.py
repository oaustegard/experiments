#!/usr/bin/env python3
"""Haiku 5.5 as the prompt-time reader: one call per turn, the prompt and the short context before it, no outcome.
Runs on the validation fifth and the test period -> data/haiku_fore.jsonl (resumes)."""
import json
from concurrent.futures import ThreadPoolExecutor
from common import DATA, load, is_test
from digest import foresight
from llm import call

SYSTEM = """You route requests in a Claude Code session, where an AI agent works with a shell, files, the web, GitHub and subagents. You see one user message and a little of the conversation before it. Predict what the work it asks for will turn out to be.

Answer with one JSON object and nothing else:
{"tier": "haiku" | "sonnet" | "opus" | "fable", "effort": "low" | "medium" | "high" | "xhigh"}

tier is the least capable model that would do the work reliably and well:
- haiku: mechanical or fully specified work, a short factual answer, or code whose correctness an existing test decides.
- sonnet: a bounded task with a named deliverable; nothing important has to be found out first.
- opus: a goal the agent has to work out for itself and carry through without asking: discovery, design, debugging an unknown cause, judgement across many files or sources.
- fable: depth matters more than cost: novel research, subtle correctness or security reasoning, a long autonomous project.

effort is how much reasoning per step the work needs: low (routine), medium, high (a design choice, a non-obvious cause), xhigh (derivation, subtle multi-step reasoning, hard debugging)."""

T = [t for t in load() if t.get("opus")]
tr = [t for t in T if not is_test(t)]
cut = sorted(t["ts"] for t in tr)[int(len(tr) * 0.8)]
todo = [t for t in T if is_test(t) or t["ts"] >= cut]
out = DATA / "haiku_fore.jsonl"
done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()
todo = [t for t in todo if t["id"] not in done]


def run(t):
    text, cost, sec = call(foresight(t), "haiku", SYSTEM)
    rec = {"id": t["id"], "cost": cost, "sec": sec, "tier": None, "effort": None}
    try:
        a = json.loads(text[text.index("{"): text.rindex("}") + 1])
        if a.get("tier") in ("haiku", "sonnet", "opus", "fable") and a.get("effort") in ("low", "medium", "high", "xhigh"):
            rec.update(tier=a["tier"], effort=a["effort"])
    except (ValueError, AttributeError, TypeError):
        pass
    return rec


spent = 0.0
with ThreadPoolExecutor(3) as ex, open(out, "a") as f:
    for i, rec in enumerate(ex.map(run, todo)):
        spent += rec["cost"] or 0
        f.write(json.dumps(rec) + "\n"); f.flush()
        if i % 50 == 0:
            print(i, len(todo), f"${spent:.2f}", flush=True)
print("done", f"${spent:.2f}")
