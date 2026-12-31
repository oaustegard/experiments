"""Write tasks.json (two prompt variants), the task folders and the answer key into work/."""
import json, pathlib, random, shutil
from check_edits import SRC, diff
from edits import E
W = pathlib.Path(__file__).parent / "work"; shutil.rmtree(W / "files", ignore_errors=True)
keys = sorted(E); random.Random(20261231).shuffle(keys)
split = [("p%d" % (i + 1), "practice", keys[40 + 5 * i: 45 + 5 * i]) for i in range(3)] + [("h%d" % (i + 1), "held_out", keys[5 * i: 5 * i + 5]) for i in range(8)]
PROMPT = """`packaging/` is the source of a Python library. `edits/` holds {n} separate proposed edits to it, `1.diff` to `{n}.diff`. Each was submitted as a refactor that changes nothing a user of the library can see. Some of them do change something.

For each edit, applied alone to `packaging/`, decide whether any input exists for which the library's public API then behaves differently: another return value, `str()`, `repr()`, equality, hash equality or exception. Names that start with an underscore are not public API. Speed does not count.

Write `answer.json` in the current directory: {{"changes_behaviour": [the numbers of the edits that change behaviour]}}. You cannot run code.{skill}"""
tasks, plain, key = [], [], {}
for name, sp, ks in split:
    d = W / "files" / name; (d / "edits").mkdir(parents=True)
    shutil.copytree(SRC, d / "packaging", ignore=shutil.ignore_patterns("__pycache__"))
    for i, k in enumerate(ks, 1): (d / "edits" / f"{i}.diff").write_text(diff(k))
    t = dict(name=name, split=sp, files=f"files/{name}")
    tasks.append(t | {"prompt": PROMPT.format(n=len(ks), skill="\n\nUse the reasoning-semiformally skill.")})
    plain.append(t | {"prompt": PROMPT.format(n=len(ks), skill="")})
    key[name] = {"edits": ks, "answer": [i for i, k in enumerate(ks, 1) if E[k][3]]}
    print(name, sp, ks, key[name]["answer"])
(W / "tasks.json").write_text(json.dumps(tasks, indent=1)); (W / "tasks-plain.json").write_text(json.dumps(plain, indent=1))
(W / "key.json").write_text(json.dumps(key, indent=1))
