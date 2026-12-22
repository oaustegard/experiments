"""lane_agent.py against a scripted chat server: what it sends, when it stops, and what it reports."""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import lanes

HERE = Path(__file__).resolve().parent
SUBMIT = "echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT && echo 'made x'"


def reply(cmd=None, text="", thought="t", finish=None):
    msg = {"role": "assistant", "content": text or None, "reasoning": thought}
    if cmd:
        msg["tool_calls"] = [{"id": "c1", "type": "function", "function": {"name": "bash", "arguments": json.dumps({"command": cmd})}}]
    return {"choices": [{"message": msg, "finish_reason": finish or ("tool_calls" if cmd else "stop")}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}}


def drive(tmp_path, script, gate="", thinking="auto"):
    """Run the agent in a fresh repository; returns (summary of its events, the requests it sent, the repository)."""
    bodies = []

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            bodies.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            out = json.dumps(script[min(len(bodies), len(script)) - 1]).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    repo = tmp_path / "repo"
    repo.mkdir()
    subprocess.run("git init -q && git -c user.email=a@a -c user.name=a commit -q --allow-empty -m s", shell=True, cwd=repo, check=True)
    env = os.environ | {"LANE_AGENT_URL": f"http://127.0.0.1:{srv.server_port}/", "PI_LANES_GATE": gate}
    p = subprocess.run([sys.executable, str(HERE / "lane_agent.py"), "--thinking", thinking, "do it"], cwd=repo, env=env,
                       capture_output=True, text=True, timeout=60)
    srv.shutdown()
    assert p.returncode == 0, p.stderr
    s = lanes.summarize_events(p.stdout.splitlines())
    return s | {"parsed": lanes.parse_result(s["final_message"])}, bodies, repo


def last(body):
    return body["messages"][-1]["content"]


def test_passing_check_is_announced_and_a_submission_ends_the_run(tmp_path):
    s, bodies, repo = drive(tmp_path, [reply("echo hi"), reply("echo 1 > x"), reply(SUBMIT)], gate="test -f x")
    assert s["parsed"] == ("pass", "made x") and s["turns"] == 3 and s["tool_calls"] == {"bash": 3}
    assert "acceptance_check" not in last(bodies[1])  # nothing changed, nothing to say
    assert "PASSED" in last(bodies[2]) and "<returncode>0</returncode>" in last(bodies[2])
    # the model's thinking stays in the history it is sent
    assert [m.get("reasoning") for m in bodies[2]["messages"] if m["role"] == "assistant"] == ["t", "t"]


def test_a_check_that_fails_without_output_is_never_handed_back_blank(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply("echo 1 > y"), reply(SUBMIT), reply(SUBMIT)], gate="test -f x")
    assert "exited with code 1 and printed nothing. It is: test -f x" in last(bodies[1])
    assert "Not accepted" in last(bodies[2]) and "test -f x" in last(bodies[2])
    # the same failure on an unchanged tree ends the run: run 14's lane got six of these and hunted for 9 minutes
    assert len(bodies) == 3 and s["parsed"][0] == "fail" and "two submissions" in s["parsed"][1]


def test_committed_work_still_counts_as_a_change(tmp_path):
    commit = "echo 1 > x && git add -A && git -c user.email=a@a -c user.name=a commit -qm w"
    _, bodies, _ = drive(tmp_path, [reply(commit), reply(SUBMIT)], gate="test -f x")
    assert "PASSED" in last(bodies[1])


def test_auto_thinking_asks_again_without_thinking_when_a_reply_rambles(tmp_path):
    script = [reply(thought="round and round", finish="length"), reply("echo 1 > x"), reply(SUBMIT)]
    s, bodies, _ = drive(tmp_path, script)
    think = [b["chat_template_kwargs"]["enable_thinking"] for b in bodies]
    assert think == [True, False, True] and bodies[0]["max_tokens"] == 4096
    assert bodies[1]["messages"] == bodies[0]["messages"]  # the dropped reply is not in the conversation
    assert s["usage"]["output"] == 15 and s["parsed"][0] == "none"  # its tokens are counted; no check to pass


def test_auto_thinking_lets_a_long_action_finish(tmp_path):
    script = [reply(text="writing a long file", finish="length"), reply("echo 1 > x"), reply(SUBMIT)]
    _, bodies, _ = drive(tmp_path, script)
    assert bodies[1]["chat_template_kwargs"]["enable_thinking"] and bodies[1]["max_tokens"] == 32768


def test_thinking_off_and_replies_without_a_call(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply(text="done?")], thinking="off")
    assert not any(b["chat_template_kwargs"]["enable_thinking"] for b in bodies)
    assert len(bodies) == 5 and "stopped calling tools" in s["parsed"][1] and "Tool call error" in last(bodies[1])


def test_a_hung_command_is_stopped_and_reported(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_CMD_TIMEOUT", "1")
    s, bodies, _ = drive(tmp_path, [reply("echo a; sleep 30"), reply(SUBMIT)])
    assert "stopped after 1 s" in last(bodies[1]) and "<output>\na\n</output>" in last(bodies[1]) and s["tool_errors"] == {"bash": 1}
