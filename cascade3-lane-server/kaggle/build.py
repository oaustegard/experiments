"""Fill job_template.py with the tasks, the prompts (rendered by the model's own chat template) and the arms."""
import base64, json, re, sys
from pathlib import Path
import jinja2, pandas as pd, yaml

S = Path("/tmp/claude-0/s/027607092056/scratchpad")
sys.path.insert(0, str(S / "mswe/src2.1.0"))
cfg = yaml.safe_load((S / "mswe/src2.1.0/minisweagent/config/benchmarks/swebench.yaml").read_text())
env = jinja2.Environment(trim_blocks=True, lstrip_blocks=True, extensions=["jinja2.ext.loopcontrols"])
env.filters["tojson"] = lambda x, **k: json.dumps(x, ensure_ascii=False)
chat = env.from_string((S / "card/chat_template.jinja").read_text())
BASH = {"type": "function", "function": {"name": "bash", "description": "Execute a bash command", "parameters": {
    "type": "object", "properties": {"command": {"type": "string", "description": "The bash command to execute"}}, "required": ["command"]}}}


def prompt(task):
    user = jinja2.Template(cfg["agent"]["instance_template"], undefined=jinja2.StrictUndefined).render(task=task)
    return chat.render(messages=[{"role": "system", "content": cfg["agent"]["system_template"]}, {"role": "user", "content": user}],
                       tools=[BASH], add_generation_prompt=False)


run14 = next(json.loads(l)["message"]["content"][0]["text"] for l in open(S / "logs14/ddad.jsonl")
             if l.startswith("{") and '"message_end"' in l and json.loads(l)["message"]["role"] == "user")
mon = run14[run14.index("Task:") + 5:run14.index("The acceptance test is")].strip()
mon += " The acceptance test is `node @GATE@`, run from the repository root; it prints ok when everything passes."
d = pd.read_parquet(S / "swe/v.parquet").set_index("instance_id")
PIP = "uv pip install -q --python {py} "
SETUP = {"sympy/sympy": ("3.9", PIP + "mpmath==1.3.0 pytest==7.4.4"),
         "pytest-dev/pytest": ("3.9", "SETUPTOOLS_SCM_PRETEND_VERSION={v} " + PIP + "attrs iniconfig packaging pluggy==1.0.0 exceptiongroup tomli xmlschema hypothesis setuptools setuptools_scm && SETUPTOOLS_SCM_PRETEND_VERSION={v} " + PIP + "--no-build-isolation -e ."),
         "pylint-dev/pylint": ("3.9", PIP + ". && " + PIP + "pytest==7.2.2 pytest-benchmark GitPython typing_extensions")}
tasks, prompts = [], {}
gate = Path("/home/user/experiments/cascade3-lane-server/bench/monsters_gate.mjs").read_text()
if "monsters" in sys.argv[2].split(","):
    tasks.append({"id": "monsters", "repo": "https://github.com/oaustegard/experiments", "commit": "1eefbe40fedf95eb94dd6a3ef26f2d0c6e68ec3d",
                  "sparse": "lantern-maze|reciprocal-hrc-wgsl", "check": "node /opt/gate.mjs"})
    prompts["monsters"] = prompt(mon)
for i in sys.argv[2].split(","):
    if i in ("monsters", "own"):
        continue
    r = d.loc[i]; f2p = json.loads(r.FAIL_TO_PASS) if isinstance(r.FAIL_TO_PASS, str) else list(r.FAIL_TO_PASS)
    files = " ".join(x[6:] for x in r.test_patch.splitlines() if x.startswith("+++ b/"))
    names = [re.split(r"::|/", x)[-1].split("[")[0] for x in f2p]
    py, setup = SETUP[r.repo]
    tasks.append({"id": i, "repo": f"https://github.com/{r.repo}", "commit": r.base_commit, "python": py, "setup": setup.replace("{v}", f"{r.version}.0"),
                  "gold": r.patch, "test_patch": r.test_patch, "check": "{py} -m pytest -q -x -p no:cacheprovider " + files + " -k '" + " or ".join(names) + "'"})
    prompts[i] = prompt(r.problem_statement)
if "own" in sys.argv[2].split(","):
    own = json.load(open(S / "kag/own.json")); tasks += own["tasks"]
    prompts |= {k: prompt(v) for k, v in own["reports"].items()}
ARMS = {"think": {"name": "think", "think": True, "cap": 32768}, "nothink": {"name": "nothink", "think": False, "cap": 16384},
        "hybrid": {"name": "hybrid", "think": True, "cap": 2500, "redo": True}}
for n in ("draft", "draft2", "draft3"):
    ARMS[n] = {"name": n, "think": True, "cap": 4096, "redo": True, "nudge": True, "draft": True, "gate": True}
out = {"tasks": tasks, "prompts": prompts, "arms": [ARMS[a] for a in sys.argv[3].split(",")], "gate": gate,
       "templates": {k: cfg["model"][k] for k in ("observation_template", "format_error_template")},
       "parallel": int(sys.argv[4]), "ctx": 98304, "only": sys.argv[6].split(",") if len(sys.argv) > 6 else None,
       "draft": "Write a first version early, after reading only what it needs, then run it and fix what fails. Do not work out in your head what running the code would show you.",
       "nudge": "You have been planning for too long without acting, and that plan was discarded. Take the next concrete step now: write or edit the code, even if it is a rough first version, then run it and fix what fails.", "limit_s": int(sys.argv[5])}
job = (S / "kag/job_template.py").read_text().replace("__CFG__", base64.b64encode(json.dumps(out).encode()).decode())
Path(sys.argv[1]).write_text(job); compile(job, "job", "exec")
print(len(job), "bytes;", [t["id"] for t in tasks]); print(prompts[tasks[0]["id"]][:900])
