"""Fill agent_job.py with the agents, tasks and arms: python3 agent_build.py OUT.py ARMS [TASK,TASK,...]

Tasks: the ten fixes of run 15 (own-*) and the eleven boltons bugs of run 17 (bolt-*), with their hidden tests.
The old agent is lane_agent.py and its prompt at commit e124cde, before the rebuild.
"""
import base64, json, re, subprocess, sys
from pathlib import Path

S = Path("/tmp/claude-0/s/027607092056/scratchpad"); HERE = Path(__file__).resolve().parent; ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import lanes
OLD = "e124cde"
show = lambda f: subprocess.run(["git", "-C", str(ROOT), "show", f"{OLD}:cascade3-lane-server/{f}"], capture_output=True, text=True, check=True).stdout
old = {"MAX_OUT": lanes.MAX_OUT, "re": re}
src = show("lanes.py")
exec(compile(src[src.index("PARTS_RULE = f"):src.index("def agent_thinking")], "old_lanes", "exec"), old)

own = json.load(open(S / "kag/own.json"))
bugs = {}
exec((lambda s: s[s.index("T={"):s.index("if __name__")])((S / "bolt_start.py").read_text()), bugs)
HEAD = dict(navigate='test_navigate_other', spooled='test_spooled_stringio', relseek='test_jsonl_rel_seek', reverse='test_jsonl_reverse',
            timedelta='test_parse_timedelta', asciify='test_asciify', fastomd='test_fast_omd', daterange='test_daterange',
            kurtosis='test_kurtosis', millennium='test_pluralize', totext='test_to_text')


def new_file(name):
    rows = (S / name).read_text().splitlines()
    return (f"diff --git a/hid/{name} b/hid/{name}\nnew file mode 100644\n--- /dev/null\n+++ b/hid/{name}\n@@ -0,0 +1,{len(rows)} @@\n"
            + "".join(f"+{x}\n" for x in rows))


hidden = new_file("test_boltons_bugs.py") + new_file("test_boltons_strict.py")
PT = "{py} -m pytest -q -p no:cacheprovider --tb=short "
tasks, reports = list(own["tasks"]), dict(own["reports"])
for k, text in bugs["T"].items():
    tasks.append({"id": f"bolt-{k}", "repo": "https://github.com/mahmoud/boltons", "commit": "d31d821d56c8f7756af9c30a864077f2e5855321", "python": "3.12",
                  "setup": "uv pip install -q --python {py} pytest", "test_patch": hidden,
                  "check": f"{PT} hid/test_boltons_bugs.py -k {HEAD[k]} && {PT} hid/test_boltons_strict.py -k test_{k}_strict && {PT} tests"})
    reports[f"bolt-{k}"] = text
if len(sys.argv) > 3:
    keep = sys.argv[3].split(","); tasks = [t for t in tasks if t["id"] in keep]
ARMS = {"old": {"agent": "old", "args": ["--thinking", "on"], "only": "bolt-"},
        "small": {"agent": "new", "args": ["--thinking", "4096:1024"], "task": True},
        "off": {"agent": "new", "args": ["--thinking", "off"], "task": True},
        "cool": {"agent": "new", "args": ["--thinking", "off"], "task": True, "env": {"LANE_AGENT_TEMPERATURE": "0.6"}},
        "tiny": {"agent": "new", "args": ["--thinking", "1024:512"], "task": True},
        "review": {"agent": "new", "args": ["--thinking", "4096:1024", "--review"], "task": True},
        "free": {"agent": "new", "args": ["--thinking", "on"], "task": True}}
arms = []
for a in sys.argv[2].split(","):
    name, _, reps = a.partition("*")
    arms.append(ARMS[name] | {"name": name, "reps": int(reps or 1)})
cfg = {"tasks": tasks, "reports": {t["id"]: reports[t["id"]] for t in tasks}, "arms": arms, "parallel": 6, "ctx": 81920, "limit_s": 3000,
       "stop_starting_s": int(sys.argv[4]) if len(sys.argv) > 4 else 15000, "think_end": lanes.THINK_END, "shim": (HERE / "shim.py").read_text(),
       "template": (S / "card/chat_template.jinja").read_text(),
       "agents": {"old": {"lane_agent.py": show("lane_agent.py")},
                  "new": {f: (ROOT / f).read_text() for f in ("lane_agent.py", "context_pack.py")}},
       "prompts": {"old": old["agent_prompt"]("implement", "@TASK@"), "new": lanes.agent_prompt("implement", "@TASK@")}}
if sys.argv[1].endswith(".json"):
    Path(sys.argv[1]).write_text(json.dumps(cfg)); sys.exit()
job = (HERE / "agent_job.py").read_text().replace("__CFG__", base64.b64encode(json.dumps(cfg).encode()).decode())
compile(job, "job", "exec"); Path(sys.argv[1]).write_text(job)
print(len(job), "bytes;", len(tasks), "tasks;", [(a["name"], a["reps"]) for a in arms])
