"""Score calls-MODEL.jsonl and write results.json."""
import json, math, pathlib, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent.parent)); from edits import E
H = pathlib.Path(__file__).parent; C = [json.loads(l) for l in (H / f"calls-{sys.argv[1]}.jsonl").read_text().splitlines()]
flag = lambda c: {"BUGGY": True, "CONCERNS": True, "CORRECT": False, "LIKELY_CORRECT": False}.get(c["verdict"])
R, right = {}, {}
for a in ("semiformal", "plain"):
    X = [c for c in C if c["arm"] == a]; right[a] = {c["edit"]: flag(c) is not None and flag(c) == E[c["edit"]][3] for c in X}
    R[a] = dict(calls=len(X), right=sum(right[a].values()), missed=sorted(c["edit"] for c in X if E[c["edit"]][3] and not flag(c)), false_alarms=sorted(c["edit"] for c in X if not E[c["edit"]][3] and flag(c)),
                parse_fail=sum(flag(c) is None for c in X), cost=round(sum(c["cost"] for c in X) / len(X), 4), over_3000=sum(c["out"] >= 3000 for c in X), seconds=sorted(c["seconds"] for c in X)[len(X) // 2],
                verdicts={v: sum(c["verdict"] == v for c in X) for v in sorted({c["verdict"] for c in X})})
both = right["semiformal"].keys() & right["plain"].keys()
s = sum(right["semiformal"][e] and not right["plain"][e] for e in both); p = sum(right["plain"][e] and not right["semiformal"][e] for e in both); n = s + p
tail = lambda k: round(sum(math.comb(n, i) for i in range(k, n + 1)) / 2 ** n, 3)
R["paired"] = dict(only_semiformal_right=s, only_plain_right=p, p_semiformal_better=tail(s), p_plain_better=tail(p)); R["total_cost"] = round(sum(c["cost"] for c in C), 2)
(H / "results.json").write_text(json.dumps(R, indent=1) + "\n"); print(json.dumps(R, indent=1))
