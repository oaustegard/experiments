#!/usr/bin/env python3
"""Jev reads two observable events as yes/no questions (noul), so each label is a probability:

  rejected   for each dispatch: did the main assistant, in what it wrote after the subagent's result, find the
             result wrong, incomplete or unusable, and redo, correct or discard it?
  corrected  for each human turn with a next human prompt: does that prompt say the previous work was wrong,
             incomplete or not what was asked, or ask for it to be fixed or redone?

Appends to data/jev_rejected.jsonl and data/jev_corrected.jsonl; resumes.
"""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, "/home/user/claude-workspace/scripts")
import model_advisor as ma
from digest import ADVISOR

HERE = Path(__file__).parent
REJ = ("Did the main assistant, right after reading the subagent's result, find that result wrong, incomplete or "
       "unusable, so that it redid, corrected, re-dispatched or discarded that work? Using the result, acting on its "
       "findings, waiting for other agents, or moving on to the next step is not rejection.")
COR = ("Does the user's message say the assistant's previous work was wrong, incomplete, careless or not what was asked, "
       "or ask it to fix, redo or reconsider that work? A new request, a go-ahead or a follow-up question is not a correction.")


def ask(state, q):
    for _ in range(3):
        try:
            return float(ma._jev(state, {"x": {"type": "noul", "instructions": q}})["x"]["noul"])
        except Exception:  # noqa: BLE001  a failed call leaves the field absent
            pass
    return None


def rej(d):
    st = {"setting": "A main assistant in a Claude Code session delegated a task to a subagent and read its result.",
          "task": (d.get("description") or "") + "\n" + (d.get("prompt") or "")[:800],
          "subagent_result": (d.get("report") or "")[:1200], "what_the_main_assistant_wrote_right_after": (d.get("after") or "")[:1200]}
    return {"id": d["id"], "p": ask(st, REJ)}


def cor(t):
    st = {"setting": "A user's next message in a Claude Code session, after the assistant's reply.",
          "assistant_reply_ended": ADVISOR.sub("", t.get("final_text") or "")[-1200:],
          "user_next_message": ADVISOR.sub("", t.get("next_prompt") or "")[:1500]}
    return {"id": t["id"], "p": ask(st, COR)}


def run(name, items, fn):
    out = HERE / "data" / f"jev_{name}.jsonl"
    done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()
    todo = [x for x in items if x["id"] not in done]
    with ThreadPoolExecutor(8) as ex, open(out, "a") as f:
        for i, r in enumerate(ex.map(fn, todo)):
            f.write(json.dumps(r) + "\n")
            if i % 200 == 0:
                f.flush(); print(name, i, len(todo), flush=True)


ma.TIMEOUT = 20
REVIEW = ("fresh-eyes", "fresh eyes", "review", "verify", "verif", "audit", "read of", "check ")
D = [d for d in map(json.loads, open(HERE / "data" / "dispatches.jsonl"))
     if d.get("after") and d["type"] not in ("reviewer", "auditor", "editor")
     and not any(k in (d.get("description") or "").lower() for k in REVIEW)]
run("rejected", D, rej)
T = []
for t in map(json.loads, open(HERE / "data" / "turns_all.jsonl")):
    if t["kind"] == "human" and t.get("next_kind") == "human" and t.get("next_prompt"):
        t["id"] = t.get("id") or f"{t['sid'][:8]}#{t['idx']}"
        T.append(t)
run("corrected", T, cor)
print("done")
