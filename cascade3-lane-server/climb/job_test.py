"""One round of climb/job.py with a toy repository and a stand-in for vLLM (needs root: lanes run as their own users)."""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
import lane_agent

CALC = "def add(a, b):\n    return a - b\n"
HIDDEN = "diff --git a/hid/test_h.py b/hid/test_h.py\nnew file mode 100644\n--- /dev/null\n+++ b/hid/test_h.py\n@@ -0,0 +1,2 @@\n+from calc import add\n+assert add(1, 2) == 3\n"


@pytest.mark.skipif(os.geteuid() != 0, reason="lanes run as separate users")
def test_a_round_forks_grades_and_sums_up(tmp_path, monkeypatch, capsys):
    made = [0]

    class Model(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, text):
            self.send_response(200)
            self.send_header("Content-Length", str(len(text)))
            self.end_headers()
            self.wfile.write(text)

        def do_GET(self):
            self.send(f'vllm:generation_tokens_total{{engine="0"}} {made[0]}\nvllm:num_preemptions_total{{engine="0"}} 0.0\n'.encode())

        def do_POST(self):
            q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            made[0] += 5
            fix = {"id": "c", "type": "function", "function": {"name": "Edit", "arguments": json.dumps({"file_path": "calc.py", "old_string": "a - b", "new_string": "a + b"})}}
            check = q["messages"][-1]["content"] == lane_agent.ASK_CHECK
            msg = {"role": "assistant", "content": "```python\nfrom calc import add\nassert add(1, 2) == 3\n```"} if check else {"role": "assistant", "content": None, "tool_calls": [fix]}
            if any(c["function"]["name"] == "Edit" for m in q["messages"] for c in m.get("tool_calls") or []):       # its edit is made
                msg = {"role": "assistant", "content": "DONE"}
            self.send(json.dumps({"choices": [{"message": msg, "finish_reason": "stop"}], "usage": {"prompt_tokens": 9, "completion_tokens": 5, "total_tokens": 14}}).encode())

    model = ThreadingHTTPServer(("127.0.0.1", 0), Model)
    threading.Thread(target=model.serve_forever, daemon=True).start()
    here = tmp_path / "job"
    here.mkdir()
    (here / "tasks.json").write_text(json.dumps({"ctx": 9999, "reports": {"toy": "add() in calc.py subtracts"}, "serve": [], "weights": "",
                                                 "tasks": [{"id": "toy", "test_patch": HIDDEN, "check": "PYTHONPATH=. python3 hid/test_h.py"}]}))
    text = (ROOT / "climb/job.py").read_text().replace("http://127.0.0.1:8000", f"http://127.0.0.1:{model.server_port}").replace(
        '"/tmp/w"', repr(str(tmp_path / "w"))).replace("/opt/agents", str(tmp_path / "agents")).replace("/opt/env", str(tmp_path / "env"))
    space = {"__name__": "job", "__file__": str(here / "job.py")}
    exec(compile(text, "job.py", "exec"), space)
    base = tmp_path / "w/base/toy"
    base.mkdir(parents=True)
    (tmp_path / "w/check").mkdir()
    (base / "calc.py").write_text(CALC)
    subprocess.run("git init -q && git add -A && git -c user.email=a@a -c user.name=a commit -qm b", shell=True, cwd=base, check=True)
    (tmp_path / "env/toy/bin").mkdir(parents=True)
    os.symlink("/usr/bin/python3", tmp_path / "env/toy/bin/python")
    p = tmp_path
    while str(p) != "/tmp":        # the lanes' users must reach the agent file
        os.chmod(p, 0o755)
        p = p.parent
    for i in range(2):
        subprocess.run(["useradd", "-M", f"u{i}"], capture_output=True)
    space["serve"] = lambda extra: None
    rnd = {"name": "r1", "limit_s": 60, "prompt": "{where} @TASK@", "agent": {f: (ROOT / f).read_text() for f in ("lane_agent.py", "context_pack.py")},
           "arms": [{"name": "fork", "lanes": 2, "reps": 2, "args": ["--thinking", "off", "--fork", "3:2"]}]}
    space["run_round"](rnd)
    s = json.loads((here / "out/r1/fork.summary.json").read_text())
    row = json.loads((here / "out/r1/toy--fork-0.json").read_text())
    assert s["passed"] == 2 and s["of"] == 2 and s["tokens"] == 80, capsys.readouterr().out
    assert row["fork"]["settled"] and row["fork"]["checks_that_count"] == 2 and "+    return a + b" in row["diff"]
