"""Compare arms. usage: analyse.py ARM=folder[,folder] ..."""
import json, pathlib, random, sys
from edits import E
W = pathlib.Path(__file__).parent / "work"; K = json.loads((W / "key.json").read_text())
arms = {a: [p.parent for f in fs.split(",") for p in sorted((W / f).glob("*/result.json"))] for a, fs in (x.split("=") for x in sys.argv[1:])}
runs = {}
for a, ds in arms.items():
    R = []
    for d in ds:
        r = json.loads((d / "result.json").read_text()); k = K[r["task"]]; want = set(k["answer"])
        try: got = {int(x) for x in json.loads((d / "work/answer.json").read_text())["changes_behaviour"]}
        except Exception: got = None
        r["miss"] = [k["edits"][i - 1] for i in want - got] if got is not None else ["?"]
        r["false"] = [k["edits"][i - 1] for i in got - want if 0 < i <= 5] if got is not None else []
        r["passed"] = got == want  # recomputed, so a corrected key applies to runs graded with the old one
        R.append(r)
    runs[a] = R; n = len(R); med = lambda f: sorted(x[f] for x in R)[n // 2]
    cnt = lambda f: {e: sum(e in x[f] for x in R) for e in sorted({e for x in R for e in x[f]})}
    print(f"{a}: {sum(bool(x['passed']) for x in R)}/{n} passed, ungraded {sum(x['passed'] is None for x in R)}, skill unopened {sum(x['skill_used'] is False for x in R)}, mean ${sum(x['cost_usd'] for x in R)/n:.4f}, median {med('seconds'):.0f} s")
    print("  by task", {t: sum(bool(x["passed"]) for x in R if x["task"] == t) for t in sorted({x["task"] for x in R})})
    print("  missed", cnt("miss"), "| false alarms", cnt("false"))
def perm(a, b, n=200000):
    rng = random.Random(0); tasks = sorted({x["task"] for x in runs[a]})
    G = [([bool(x["passed"]) for x in runs[a] if x["task"] == t], [bool(x["passed"]) for x in runs[b] if x["task"] == t]) for t in tasks]
    obs = sum(sum(p) - sum(q) for p, q in G); hi = 0
    for _ in range(n):
        s = 0
        for p, q in G:
            z = p + q; rng.shuffle(z); s += sum(z[:len(p)]) - sum(z[len(p):])
        hi += s >= obs
    return obs, hi / n
for a, b in (("best", "facts"), ("facts", "best"), ("none", "best"), ("none", "facts")):
    if a in runs and b in runs: print(f"{a} minus {b}: {perm(a, b)[0]:+d} passes, one-sided p = {perm(a, b)[1]:.3f}")

(pathlib.Path(__file__).parent / "results.json").write_text(json.dumps({a: {"passed": sum(bool(x["passed"]) for x in R), "runs": len(R),
    "edit_errors": sum(len(x["miss"]) + len(x["false"]) for x in R), "edits": 5 * len(R), "cost": round(sum(x["cost_usd"] for x in R) / len(R), 4),
    "seconds": sorted(x["seconds"] for x in R)[len(R) // 2], "by_task": {t: sum(bool(x["passed"]) for x in R if x["task"] == t) for t in sorted(K) if t[0] == "h"}}
    for a, R in runs.items()} | {"p": {f"{a}>{b}": round(perm(a, b)[1], 3) for a, b in (("best", "facts"), ("none", "best"), ("none", "facts"))}}, indent=1) + "\n")
