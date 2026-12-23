"""Queue tuning rounds for climb/job.py and read the results.

    climb.py tasks OUT.json                                    the 21 tasks with their hidden tests
    climb.py round OUT.json NAME [--serve ARGS] ARM [ARM ...]  one round; ARM is name:lanes:reps:agent arguments, for example
                                                               "fork:16:2:--thinking 1024:512 --fork 6:4"
    climb.py show DIR                                          every arm's summary and the bugs it missed
"""
import json
import shlex
import subprocess
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))


def main(argv):
    cmd, out = argv[0], Path(argv[1])
    if cmd == "tasks":
        import lanes
        subprocess.run([sys.executable, str(ROOT / "kaggle/agent_build.py"), str(out), "off"], check=True)
        cfg = json.loads(out.read_text())
        serve = [x.replace(lanes.W4, "@MODEL@") if x == lanes.W4 else "@PARSER@" if x.endswith("nano_v3_reasoning_parser.py") else x for x in lanes.SERVE[1:]]
        out.write_text(json.dumps({"tasks": cfg["tasks"], "reports": cfg["reports"], "ctx": 65536, "serve": serve,
                                   "weights": "QubridAI/Nemotron-Labs-Cascade-3-30B-A3B-W4A16"}))
        print(len(cfg["tasks"]), "tasks;", " ".join(serve))
    elif cmd == "round":
        import lanes
        name, rest = argv[2], argv[3:]
        serve = shlex.split(rest[1]) if rest[0] == "--serve" else []
        arms = []
        for a in rest[2:] if serve else rest:
            label, n, reps, args = a.split(":", 3)
            arms.append({"name": label, "lanes": int(n), "reps": int(reps), "args": shlex.split(args)})
        out.write_text(json.dumps({"name": name, "serve": serve, "limit_s": 1800, "arms": arms, "prompt": lanes.agent_prompt("implement", "@TASK@"),
                                   "agent": {f: (ROOT / f).read_text() for f in ("lane_agent.py", "context_pack.py")}}))
        print(name, [(a["name"], a["lanes"], a["reps"], a["args"]) for a in arms])
    else:
        print(f"{'round':8} {'arm':10} {'lanes':>5} {'passed':>7} {'wall s':>6} {'tok/s':>6} {'tokens/lane':>11} {'fixes/h':>7} {'lane s':>6}  missed")
        for p in sorted(out.rglob("*.summary.json")):
            s = json.loads(p.read_text())
            rows = [json.loads(x.read_text()) for x in p.parent.glob(f"*--{s['arm']}-*.json")]
            miss = Counter(r["task"].split("-", 1)[1] for r in rows if not r["pass"])
            print(f"{s['round']:8} {s['arm']:10} {s['lanes']:5} {s['passed']:3}/{s['of']:<3} {s['wall_s']:6} {s['tok_s']:6.0f} {s['tokens'] / max(1, s['of']):11.0f} "
                  f"{s['fixes_per_hour']:7.0f} {s['lane_s_median'] or 0:6.0f}  " + " ".join(k + (f"x{v}" if v > 1 else "") for k, v in miss.items()))


if __name__ == "__main__":
    main(sys.argv[1:])
