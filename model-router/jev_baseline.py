#!/usr/bin/env python3
"""The incumbents, replayed prompt-only on every human turn: the model advisor's Jev questions (tier,
judgeable, scope) and the effort-escalator's (effort), each with the state its hook sends.
Appends to data/jev.jsonl; resumes."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, "/home/user/claude-workspace/scripts")
import model_advisor as ma
from digest import ADVISOR
from incumbent import EFFORT, EFFORT_Q

HERE = Path(__file__).parent
out = HERE / "data" / "jev.jsonl"
turns = [t for t in map(json.loads, open(HERE / "data" / "turns.jsonl")) if t["kind"] == "human"]
done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()


def run(t):
    prompt = ADVISOR.sub("", t["prompt"])
    rec = {"id": t["id"]}
    try:
        a = ma._jev({"setting": ("The first message of a Claude Code session. The model works autonomously with tools "
                                 "(shell, files, web, GitHub) for as many turns as the task takes."),
                     "repository": Path(t["cwd"]).name if t.get("cwd") else None, "prompt": prompt[:ma.PROMPT_CHARS]},
                    {"tier": {"type": "choice", "instructions": ma.QUESTION, "criteria": ma.CRITERIA},
                     "judgeable": {"type": "noul", "instructions": ma.JUDGEABLE},
                     "scope": {"type": "choice", "instructions": "How much work will this session take?", "criteria": ma.SCOPE}})
        rec["tier"] = a["tier"]["probabilities"]
        rec["judgeable"] = a["judgeable"]["noul"]
        rec["scope"] = a["scope"]["probabilities"]
    except Exception as e:  # noqa: BLE001  a failed call leaves the field absent
        rec["tier_err"] = str(e)[:120]
    try:
        prev = ADVISOR.sub("", t["prev_final"] or "").strip()[-1500:] or None
        a = ma._jev({"setting": ("A user message in a Claude Code session. The model works with tools (shell, files, web, "
                                 "GitHub) until the request is done. Reasoning effort is set per turn; low is the default."),
                     "previous_assistant_reply": prev, "prompt": prompt[:4000]},
                    {"effort": {"type": "choice", "instructions": EFFORT_Q, "criteria": EFFORT}})
        rec["effort"] = a["effort"]["probabilities"]
    except Exception as e:  # noqa: BLE001
        rec["effort_err"] = str(e)[:120]
    return rec


todo = [t for t in turns if t["id"] not in done]
ma.TIMEOUT = 20
with ThreadPoolExecutor(8) as ex, open(out, "a") as f:
    for i, rec in enumerate(ex.map(run, todo)):
        f.write(json.dumps(rec) + "\n")
        if i % 100 == 0:
            f.flush(); print(i, len(todo), flush=True)
print("done")
