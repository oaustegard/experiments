#!/usr/bin/env python3
"""The effort-escalator's current Jev request (four ratings plus the asks question), replayed on every human
turn. Copied from mods/effort-escalator/hooks/policy.ts at 0fbc2f1 (2026-12-21). Appends to data/jev_esc.jsonl;
resumes."""
import json, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, "/home/user/claude-workspace/scripts")
import model_advisor as ma
from digest import ADVISOR

CRITERIA = {
    "trivial": 'Trivial: the whole job is one step with nothing to work out: answer from what is already in the conversation, a yes/no or one-fact lookup, run one named command and report it, a one-line change the message spells out. Not a go-ahead or "continue" for work with several steps.',
    "routine": "Routine: a lookup, a status check, a question, opinion or idea to discuss, a confirmation or go-ahead for work already planned, running a known command, an edit, fix or feature whose change is clear, a task with many steps that are each straightforward.",
    "moderate": "Moderate: a fix or feature whose approach has to be worked out, a change across several files, an investigation with several plausible causes, an experiment or comparison to run, a careful written deliverable.",
    "hard": "Hard: debugging whose cause stays unclear after a first look, a design tradeoff with no obvious answer, a derivation or proof, or a second attempt after a failed one. Size, step count and file count alone are not hard.",
}
ASK = {
    "none": "No request about effort: the message asks for work, answers a question, or gives a go-ahead without saying how hard to try.",
    "more": "Asks for more effort, care or depth than usual: try or think harder, be more careful or thorough, dig deeper, or says earlier attempts fell short and to put more into it.",
    "less": "Asks for less effort than usual: be quick, do not overthink, keep it light, a rough or fast answer is enough.",
}
HERE = Path(__file__).parent
out = HERE / "data" / "jev_esc.jsonl"
turns = [t for t in map(json.loads, open(HERE / "data" / "turns.jsonl")) if t["kind"] == "human"]
done = {json.loads(l)["id"] for l in open(out)} if out.exists() else set()


def run(t):
    prev = ADVISOR.sub("", t["prev_final"] or "").strip()[-1500:] or None
    state = {"setting": ("A user message in a Claude Code session. The model works with tools (shell, files, web, GitHub) "
                         "until the request is done. Reasoning effort is set per turn."),
             "previous_assistant_reply": prev, "prompt": ADVISOR.sub("", t["prompt"])[:4000]}
    q = {"effort": {"type": "choice", "instructions": ("How hard is the work this message asks for? Judge the work, read "
                                                       "with the previous reply for context, not the length of the message."),
                    "criteria": CRITERIA},
         "asks": {"type": "choice", "instructions": ("Does the person, in this message, explicitly ask for more or less "
                                                     "effort than usual on the work? Judge only what they say about how "
                                                     "hard to try, not how hard the work is."), "criteria": ASK}}
    rec = {"id": t["id"]}
    for attempt in range(3):
        try:
            a = ma._jev(state, q)
            rec["rating"] = a["effort"]["probabilities"]; rec["asks"] = a["asks"]["probabilities"]
            rec.pop("err", None)
            break
        except Exception as e:  # noqa: BLE001  a failed call leaves the fields absent
            rec["err"] = str(e)[:120]
    return rec


ma.TIMEOUT = 20
with ThreadPoolExecutor(8) as ex, open(out, "a") as f:
    for i, rec in enumerate(ex.map(run, [t for t in turns if t["id"] not in done])):
        f.write(json.dumps(rec) + "\n")
        if i % 100 == 0:
            f.flush(); print(i, flush=True)
print("done")
