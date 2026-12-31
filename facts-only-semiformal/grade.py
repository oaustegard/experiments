"""Grader for skill_loop.py: exit 0 when answer.json names exactly the edits that change behaviour."""
import json, pathlib, sys
k = json.loads((pathlib.Path(__file__).parent / "work/key.json").read_text())[sys.argv[1]]
def answer(work):
    a = json.loads((pathlib.Path(work) / "answer.json").read_text())["changes_behaviour"]
    return {int(x) for x in a}
try: got = answer(sys.argv[2])
except Exception as e: print(f"no usable answer.json: {type(e).__name__}"); sys.exit(1)
want = set(k["answer"]); names = dict(enumerate(k["edits"], 1))
for i in sorted(want ^ got): print(("missed" if i in want else "false alarm") + f" {i} {names.get(i)}")
sys.exit(bool(want ^ got))
