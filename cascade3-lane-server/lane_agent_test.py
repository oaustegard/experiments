"""lane_agent.py against a scripted chat server: what it sends, when it stops, and what it reports."""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

import lane_agent
import lanes

HERE = Path(__file__).resolve().parent
SUBMIT = "echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT && echo 'made x'"


def reply(cmd=None, text="", thought="t", tool="Bash", finish=None, **args):
    msg = {"role": "assistant", "content": text or None, "reasoning": thought}
    if cmd or args:
        args = args or {"command": cmd}
        msg["tool_calls"] = [{"id": "c1", "type": "function", "function": {"name": tool, "arguments": json.dumps(args)}}]
    return {"choices": [{"message": msg, "finish_reason": finish or ("tool_calls" if msg.get("tool_calls") else "stop")}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}}


def args_of(r):
    return r["choices"][0]["message"]["tool_calls"][0]["function"]["arguments"]


def drive(tmp_path, script, gate="", args=(), files=None, drafts=None, forked=None):
    """Run the agent in a fresh repository; returns (summary of its events, the requests it sent, the repository)."""
    bodies, forked, longer = [], [] if forked is None else forked, {}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            bodies.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            asked = bodies[-1]["messages"][-1]["content"]
            kind = next((k for k, text in (("changes", lane_agent.ASK_CHANGE), ("checks", lane_agent.ASK_CHECK)) if asked == text), None)
            if asked == lane_agent.ASK_SCRIPT:
                forked.append(bodies.pop())
                out = json.dumps(drafts.get("again", [reply(text="no")])[0]).encode()
            elif kind:        # a fork's requests arrive in any order
                forked.append(bodies.pop())
                got = drafts[kind].pop()
                got = got if isinstance(got, list) else [got]
                longer.update({args_of(a): b for a, b in zip(got, got[1:])})
                out = json.dumps(got[0]).encode()
            elif any(m["content"] == lane_agent.ASK_CHANGE for m in bodies[-1]["messages"]):     # a draft's later reply
                said = [m for m in bodies[-1]["messages"] if m["role"] == "assistant"][-1]
                forked.append(bodies.pop())
                out = json.dumps(longer.get(said["tool_calls"][0]["function"]["arguments"], reply(text="DONE"))).encode()
            else:
                out = json.dumps(script[min(len(bodies), len(script)) - 1]).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(out)))
            self.end_headers()
            self.wfile.write(out)

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    repo = tmp_path / "repo"
    repo.mkdir()
    for name, text in (files or {}).items():
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text(text)
    subprocess.run("git init -q && git add -A && git -c user.email=a@a -c user.name=a commit -q --allow-empty -m s", shell=True, cwd=repo, check=True)
    env = os.environ | {"LANE_AGENT_URL": f"http://127.0.0.1:{srv.server_port}/", "PI_LANES_GATE": gate}
    p = subprocess.run([sys.executable, str(HERE / "lane_agent.py"), *args, "do it {where}"], cwd=repo, env=env,
                       capture_output=True, text=True, timeout=60)
    srv.shutdown()
    assert p.returncode == 0, p.stderr
    s = lanes.summarize_events(p.stdout.splitlines())
    return s | {"parsed": lanes.parse_result(s["final_message"])}, bodies, repo


def last(body):
    return body["messages"][-1]["content"]


CODE = {"pkg/calc.py": "LIMIT = 3\n\n\ndef add(a, b):\n    return a - b if a < LIMIT else 0\n\n\ndef other():\n    return 1\n",
        "tests/test_calc.py": "import sys; sys.path.insert(0, '.')\nfrom pkg.calc import other\n\n\ndef test_other():\n    assert other() == 1\n"}
FIX = reply(tool="Edit", file_path="pkg/calc.py", old_string="a - b", new_string="a + b")
TASK = ("--task", "add() in pkg/calc.py subtracts")


def test_starting_context_has_the_named_function_what_it_uses_and_its_tests(tmp_path):
    _, bodies, _ = drive(tmp_path, [FIX, reply(text="done")], args=TASK, files=CODE)
    system, user, turn, code, *_ = bodies[0]["messages"]
    assert f"The repository is at {os.path.realpath(tmp_path)}" in user["content"] and "tests/" in user["content"]
    call = turn["tool_calls"][0]["function"]
    assert turn["role"] == "assistant" and call["name"] == "Read" and json.loads(call["arguments"])["file_path"].endswith("/pkg/calc.py")
    assert "4\tdef add(a, b):" in code["content"] and "1\tLIMIT = 3" in code["content"] and "def other" not in code["content"]


def test_an_edit_and_a_closing_sentence_are_a_whole_run(tmp_path):
    s, bodies, repo = drive(tmp_path, [FIX, reply(text="add now adds")], args=TASK, files=CODE)
    assert len(bodies) == 2 and "a + b" in (repo / "pkg/calc.py").read_text()
    assert "4\tdef add(a, b):" in last(bodies[1]) and "related tests pass" in last(bodies[1])
    assert s["parsed"] == ("none", "add now adds") and s["tool_calls"] == {"Edit": 1}


def test_breaking_a_related_test_is_reported_and_blocks_the_end_once(tmp_path):
    bad = reply(tool="Edit", file_path="pkg/calc.py", old_string="return 1", new_string="return 2")
    s, bodies, _ = drive(tmp_path, [bad, reply(text="done"), reply(text="done")], args=TASK, files=CODE)
    assert "related tests fail" in last(bodies[1]) and last(bodies[2]).startswith("Not accepted")
    assert len(bodies) == 3 and s["parsed"][0] == "fail"


def test_no_change_and_no_call_is_asked_about_once(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply(text="nothing to do")])
    assert len(bodies) == 2 and "No file has changed" in last(bodies[1])


def test_edit_errors_show_where_to_look(tmp_path):
    miss = reply(tool="Edit", file_path="pkg/calc.py", old_string="    return a-b if a < LIMIT else 0", new_string="x")
    twice = reply(tool="Edit", file_path="pkg/calc.py", old_string="return", new_string="x")
    broken = reply(tool="Edit", file_path="pkg/calc.py", old_string="def other():", new_string="def other(:")
    _, bodies, _ = drive(tmp_path, [miss, twice, broken, reply(text="x")], files=CODE)
    assert "return a - b if a < LIMIT" in last(bodies[1]) or "closest place" in last(bodies[1])
    assert "occurs 2 times" in last(bodies[2]) and "does not parse" in last(bodies[3])


def test_read_grep_and_a_wrong_tool_name(tmp_path):
    script = [reply(tool="Read", file_path="pkg/calc.py", offset=4, limit=2), reply(tool="Grep", pattern="def add\\|LIMIT ="),
              reply(tool="grep", pattern="def add"), reply(tool="Search", q="x"), reply(tool="Read", file_path="no.py"), reply(SUBMIT)]
    _, bodies, _ = drive(tmp_path, script, files=CODE)
    assert last(bodies[1]).startswith("4\tdef add") and "more lines" in last(bodies[1])
    assert "pkg/calc.py:1:" in last(bodies[2]) and "pkg/calc.py:4:" in last(bodies[2])
    assert "pkg/calc.py:4:" in last(bodies[3]) and "call one of" in last(bodies[4]) and "Read failed" in last(bodies[5])


def test_thinking_budget_is_large_first_and_after_a_failure_and_small_otherwise(tmp_path):
    _, bodies, _ = drive(tmp_path, [reply("true"), reply("false"), reply("true"), reply(SUBMIT)], args=("--thinking", "4096:512"))
    assert [b["thinking_token_budget"] for b in bodies] == [4096, 512, 4096, 512]
    _, bodies, _ = drive(tmp_path / "b", [reply(SUBMIT)], args=("--thinking", "off")) if (tmp_path / "b").mkdir() is None else None
    assert bodies[0]["chat_template_kwargs"]["enable_thinking"] is False and "thinking_token_budget" not in bodies[0]


def test_review_shows_the_change_once_before_the_end(tmp_path):
    _, bodies, _ = drive(tmp_path, [FIX, reply(text="done"), reply(text="checked")], args=(*TASK, "--review"), files=CODE)
    assert len(bodies) == 3 and "+    return a + b" in last(bodies[2])


def test_the_callers_check_is_announced_and_decides(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply("echo a > y"), reply("echo a > x"), reply(SUBMIT)], gate="test -f x")
    assert "still fails" in last(bodies[1]) and "exited with code 1 and printed nothing" in last(bodies[1])
    assert "PASSED" in last(bodies[2]) and s["parsed"] == ("pass", "made x")


def test_a_failing_check_refuses_the_submission_and_ends_after_two(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply(SUBMIT)], gate="test -f x")
    assert len(bodies) == 2 and s["parsed"][0] == "fail"


def test_a_repeated_call_is_warned_about_then_stopped(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply("cat nowhere.py")])
    assert len(bodies) == 8 and s["parsed"][0] == "fail"
    results = [m["content"] for m in bodies[-1]["messages"] if m["role"] == "tool"]
    assert "exact call" not in results[1] and "3 times in a row" in results[2]


def test_repeats_with_other_work_between_them_are_allowed(tmp_path):
    _, bodies, _ = drive(tmp_path, [reply("cat nowhere.py"), reply("ls")] * 6 + [reply(SUBMIT)])
    assert len(bodies) == 13


def test_bash_only_lanes_get_one_tool_and_their_reply_is_the_report(tmp_path):
    s, bodies, _ = drive(tmp_path, [reply("ls"), reply(text="the report")], args=("--tools", "bash"))
    assert [t["function"]["name"] for t in bodies[0]["tools"]] == ["Bash"] and s["parsed"][1] == "the report"


def test_a_hung_command_is_stopped_and_reported(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_CMD_TIMEOUT", "1")
    _, bodies, _ = drive(tmp_path, [reply("echo hi; sleep 30"), reply(SUBMIT)])
    assert "stopped after 1 s" in last(bodies[1]) and "hi" in last(bodies[1])


def test_a_small_named_class_is_whole_and_files_outside_the_repository_are_never_read(tmp_path, monkeypatch):
    import context_pack
    (tmp_path / "secret.py").write_text("def outside(): pass\n")
    repo = tmp_path / "r"
    repo.mkdir()
    (repo / "a.py").write_text("import os\n\nclass A:\n    def go(self):\n        return self.step()\n\n    def step(self):\n        return 1\n")
    subprocess.run("git init -q && git add -A && git -c user.email=a@a -c user.name=a commit -qm s", shell=True, cwd=repo, check=True)
    monkeypatch.chdir(repo)
    _, calls, command = context_pack.collect("In a.py, A.go is wrong. See missing.py and ../secret.py")
    assert calls == [("Read", {"file_path": "a.py", "offset": 3, "limit": 6})] and command == ""


def test_a_property_made_from_a_method_brings_the_method(tmp_path, monkeypatch):
    import context_pack
    body = "".join(f"    def m{i}(self):\n        return {i}\n\n" for i in range(80))
    (tmp_path / "s.py").write_text(f"class S:\n{body}    def _calc(self):\n        return 0.0\n    kurt = Prop('kurt', _calc)\n")
    subprocess.run("git init -q && git add -A && git -c user.email=a@a -c user.name=a commit -qm s", shell=True, cwd=tmp_path, check=True)
    monkeypatch.chdir(tmp_path)
    _, calls, _ = context_pack.collect("In s.py, S.kurt ignores the default")
    assert calls == [("Read", {"file_path": "s.py", "offset": 242, "limit": 3})]


def test_a_scratch_script_in_home_stays_out_of_the_repository_and_can_import_it(tmp_path, monkeypatch):
    monkeypatch.setenv("HOME", str(tmp_path))
    monkeypatch.delenv("PYTHONPATH", raising=False)
    wrote = reply(tool="Write", file_path="$HOME/check.py", content="from pkg.calc import add\nprint('sum', add(2, 5))\n")
    _, bodies, repo = drive(tmp_path, [wrote, reply("python3 $HOME/check.py"), FIX, reply(text="fixed")], args=TASK, files=CODE)
    assert "sum -3" in last(bodies[2]) and (tmp_path / "check.py").exists() and not (repo / "$HOME").exists()


def test_a_wrong_directory_is_corrected_when_only_one_file_can_be_meant(tmp_path):
    fix = reply(tool="Edit", file_path="/root/pkgg/calc.py", old_string="a - b", new_string="a + b")
    _, bodies, repo = drive(tmp_path, [fix, reply(tool="Read", file_path="/x/none.py"), reply(SUBMIT)], files=CODE)
    assert "This is pkg/calc.py" in last(bodies[1]) and "a + b" in (repo / "pkg/calc.py").read_text()
    assert "Read failed" in last(bodies[2])


def test_a_lane_that_keeps_checking_a_finished_change_is_told_to_stop_then_stopped(tmp_path):
    s, bodies, repo = drive(tmp_path, [FIX] + [reply(f"echo {i}") for i in range(20)], args=TASK, files=CODE)
    assert len(bodies) == 10 and s["parsed"][0] == "none" and "a + b" in (repo / "pkg/calc.py").read_text()
    assert "finish now" not in last(bodies[2]) and "finish now" in last(bodies[3]) and "5 steps since" in last(bodies[6])


def test_a_file_a_build_rewrites_is_not_a_finished_change(tmp_path):
    steps = [reply("echo x >> AUTHORS")] + [reply(f"echo {i}") for i in range(12)] + [FIX, reply(text="fixed")]
    _, bodies, repo = drive(tmp_path, steps, args=TASK, files=CODE | {"AUTHORS": "a\n"})
    assert len(bodies) == 15 and "a + b" in (repo / "pkg/calc.py").read_text()


def test_a_new_change_or_a_failing_check_restarts_the_count(tmp_path):
    more = [reply(f"echo {i} > new{i}") if i % 4 == 0 else reply(f"echo {i}") for i in range(16)]
    _, bodies, _ = drive(tmp_path, [FIX, *more, reply(SUBMIT)], args=TASK, files=CODE)
    assert len(bodies) == 18
    (tmp_path / "b").mkdir()
    _, bodies, _ = drive(tmp_path / "b", [reply("echo a > y")] + [reply(f"echo {i}") for i in range(14)] + [reply("echo a > x")], gate="test -f x")
    assert len(bodies) > 15 and not any("steps since" in last(b) for b in bodies[:16])


def script(text):
    return reply(text=f"```python\n{text}\n```")


PATH = "import sys; sys.path.insert(0, '.')\nfrom pkg.calc import add\n"
RIGHT = script(PATH + "assert add(1, 2) == 3")
ALSO_RIGHT = script(PATH + "open('left.txt', 'w').write('x')\nassert add(2, 2) == 4")
WRONG = script(PATH + "assert add(1, 2) == 5")
USELESS = script(PATH + "assert add(9, 9) == 0")      # passes before the change, so it says nothing
DONE = reply(text="DONE")
WORSE = reply(tool="Edit", file_path="pkg/calc.py", old_string="a - b", new_string="a * b")
BROKEN = reply(tool="Edit", file_path="pkg/calc.py", old_string="def other():\n    return 1", new_string="def other():\n    return 2")


def test_a_fork_keeps_the_change_most_replies_and_checks_agree_on(tmp_path):
    asked = []
    s, bodies, repo = drive(tmp_path, [FIX, DONE], args=(*TASK, "--fork", "5:4"), files=CODE, forked=asked, drafts={
        "changes": [WORSE, FIX, BROKEN, reply(text="I would edit add")], "checks": [RIGHT, WRONG, USELESS, ALSO_RIGHT]})
    assert len(bodies) == 2 and len(asked) == 8 + 3 and "a + b" in (repo / "pkg/calc.py").read_text()
    assert s["parsed"][0] == "none" and "pkg/calc.py" in s["parsed"][1] and s["usage"]["output"] == 5 + 5 + 11 * 5
    assert not (repo / "left.txt").exists()
    start = bodies[0]["messages"]
    assert all(b["messages"][:len(start)] == start and b["tools"] == bodies[0]["tools"] for b in asked), "they share the cached prompt"


def test_a_fork_without_agreement_hands_the_best_draft_and_the_failing_check_to_the_lane(tmp_path):
    s, bodies, repo = drive(tmp_path, [WORSE, DONE, FIX, reply(text="fixed")], args=(*TASK, "--fork", "2:1"), files=CODE,
                            drafts={"changes": [BROKEN], "checks": [RIGHT]})
    said = bodies[2]["messages"][-1]
    assert said["role"] == "user" and "a * b" in said["content"] and "assert add(1, 2) == 3" in said["content"]
    assert "return 1" in (repo / "pkg/calc.py").read_text()


def test_a_fork_with_no_usable_draft_goes_on_as_before(tmp_path):
    _, bodies, repo = drive(tmp_path, [reply(tool="Edit", file_path="pkg/calc.py", old_string="nowhere", new_string="x"), DONE, FIX, reply(text="done")],
                            args=(*TASK, "--fork", "2:1"), files=CODE, drafts={"changes": [reply(text="no")], "checks": [reply(text="no")]})
    assert len(bodies) == 4 and "a + b" in (repo / "pkg/calc.py").read_text()


def test_the_callers_check_settles_a_fork_by_itself(tmp_path):
    s, bodies, _ = drive(tmp_path, [WORSE, DONE], gate="grep -q 'a + b' pkg/calc.py", args=(*TASK, "--fork", "2:0"), files=CODE,
                         drafts={"changes": [FIX], "checks": []})
    assert len(bodies) == 2 and s["parsed"][0] == "pass"


def test_a_draft_may_take_several_replies_and_a_check_may_come_as_a_tool_call(tmp_path):
    one = reply(tool="Edit", file_path="pkg/calc.py", old_string="def add(a, b):", new_string="def add(a, b, c=0):")
    two = reply(tool="Edit", file_path="pkg/calc.py", old_string="a - b", new_string="a + b + c")
    check = reply(tool="Bash", command="python3 - <<'EOF'\n" + PATH + "assert add(1, 2, 3) == 6\nEOF")
    _, bodies, repo = drive(tmp_path, [WORSE, DONE], args=(*TASK, "--fork", "3:1"), files=CODE,
                            drafts={"changes": [[one, two]] * 2, "checks": [check]})
    assert len(bodies) == 2 and "a + b + c" in (repo / "pkg/calc.py").read_text()


def test_a_check_that_opens_a_file_first_is_asked_for_again(tmp_path):
    asked = []
    look, edit = reply(tool="Read", file_path="pkg/calc.py"), WORSE
    s, bodies, repo = drive(tmp_path, [FIX, DONE], args=(*TASK, "--fork", "2:2"), files=CODE, forked=asked,
                            drafts={"changes": [FIX], "checks": [look, edit], "again": [RIGHT]})
    assert len(bodies) == 2 and "a + b" in (repo / "pkg/calc.py").read_text()       # settled, so the lane went no further
    again = [b["messages"] for b in asked if b["messages"][-1]["content"] == lane_agent.ASK_SCRIPT]
    assert len(again) == 2 and sum("Not run" in m[-2]["content"] for m in again) == 1


def test_exploring_before_a_fork_does_not_count_as_checking(tmp_path):
    looks = [reply(f"echo {i}") for i in range(12)]
    _, bodies, _ = drive(tmp_path, [*looks, WORSE, DONE, reply("echo a"), FIX, reply(text="fixed")], args=(*TASK, "--fork", "1:1"), files=CODE,
                         drafts={"changes": [], "checks": [RIGHT]})
    assert len(bodies) >= 16


def test_a_scratch_file_does_not_start_the_fork(tmp_path):
    scratch = reply(tool="Write", file_path=str(tmp_path / "scratch.py"), content="1")
    _, bodies, _ = drive(tmp_path, [scratch, reply(SUBMIT)], args=("--fork", "2:2"))
    assert len(bodies) == 2


@pytest.mark.parametrize("path,text,name,first,last,command", [
    ("a/x.go", "package a\n\n// Add adds.\nfunc (t *T) Add(a int) int {\n\tif a > 1 {\n\t\treturn 1\n\t}\n\treturn a\n}\n\nfunc B() {}\n", "Add", 3, 9, "go test ./a"),
    ("src/x.rs", "impl T {\n    /// Adds.\n    pub fn add(a: i32) -> i32 {\n        a\n    }\n}\n", "add", 2, 5, "cd . && cargo test -q"),
    ("lib/x.js", "const y = 1;\nclass A {\n  static add(a) {\n    return a;\n  }\n}\n", "add", 3, 5, "npm run -s test"),
    ("lib/x.ts", "export const add = (\n  a: number,\n) => {\n  return a;\n};\n", "add", 1, 5, "npm run -s test")])
def test_starting_context_in_other_languages(tmp_path, monkeypatch, path, text, name, first, last, command):
    import context_pack
    test = "a/x_test.go" if path.endswith(".go") else "test/x" + os.path.splitext(path)[1]
    for f, body in ((path, text), (test, "x\n"), ("package.json", '{"scripts": {"test": "node t.js"}}')):
        (tmp_path / f).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / f).write_text(body)
    subprocess.run("git init -q && git add -A", shell=True, cwd=tmp_path, check=True)
    monkeypatch.chdir(tmp_path)
    _, calls, got = context_pack.collect(f"In {path}, `{name}` is wrong")
    assert calls[0] == ("Read", {"file_path": path, "offset": first, "limit": last - first + 1}) and got == command


BREAK = reply(tool="Edit", file_path="pkg/calc.py", old_string="a + b", new_string="a + (")
SLOW = reply("sleep 30")


def tries(tmp_path, script, seconds, files=CODE, **kw):
    s, bodies, repo = drive(tmp_path, script, args=(*TASK, "--time", str(seconds)), files=files, **kw)
    return s, bodies, (repo / "pkg/calc.py").read_text()


def test_out_of_time_ends_on_the_last_version_that_builds_and_passes(tmp_path):
    s, bodies, text = tries(tmp_path, [FIX, BREAK, SLOW], 12)
    assert "a + b if" in text and s["parsed"][0] == "fail" and "out of time" in s["final_message"] and len(bodies) == 3


def test_a_failed_try_is_followed_by_a_fresh_one(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_SECOND_TRY_S", "3")
    s, bodies, text = tries(tmp_path, [reply("echo x > scratch.py"), SLOW, FIX, reply(text="fixed")], 14)
    again = bodies[2]["messages"]
    assert "a + b" in text and "fixed" in s["final_message"] and "out of time, and no source file had changed" in again[1]["content"]
    assert not (tmp_path / "repo/scratch.py").exists() and len(again) == len(bodies[0]["messages"])


def test_the_better_try_is_kept(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_SECOND_TRY_S", "3")
    s, bodies, text = tries(tmp_path, [FIX, SLOW, SLOW], 14)
    assert "a + b" in text and len(bodies) == 3


def test_a_lane_that_only_writes_scratch_files_is_told_to_edit_the_source(tmp_path):
    steps = [reply(f"echo {i} > scratch{i}.py") for i in range(32)] + [FIX, reply(text="fixed")]
    _, bodies, repo = drive(tmp_path, steps, args=TASK, files=CODE)
    told = [i for i, b in enumerate(bodies) if "no source file has changed yet" in last(b)]
    assert told == [20, 30] and "a + b" in (repo / "pkg/calc.py").read_text()


def test_code_that_does_not_build_is_handed_back_once(tmp_path):
    files = {"go.mod": "module x\n\ngo 1.21\n", "pkg/calc.go": "package pkg\n\nfunc Add(a, b int) int { return a - b }\n", "pkg/calc.py": ""}
    bad = reply(tool="Edit", file_path="pkg/calc.go", old_string="a - b", new_string="a + c")
    good = reply(tool="Edit", file_path="pkg/calc.go", old_string="a + c", new_string="a + b")
    s, bodies, repo = drive(tmp_path, [bad, reply(text="done"), good, reply(text="fixed")], args=("--task", "Add in pkg/calc.go subtracts", "--time", "50"), files=files)
    assert "does not build" in last(bodies[2]) and "undefined: c" in last(bodies[2]) and "a + b" in (repo / "pkg/calc.go").read_text() and "fixed" in s["final_message"]


BREAK = reply(tool="Edit", file_path="pkg/calc.py", old_string="a + b", new_string="a + (")
SLOW = reply("sleep 30")


def tries(tmp_path, script, seconds, files=CODE, **kw):
    s, bodies, repo = drive(tmp_path, script, args=(*TASK, "--time", str(seconds)), files=files, **kw)
    return s, bodies, (repo / "pkg/calc.py").read_text()


def test_out_of_time_ends_on_the_last_version_that_builds_and_passes(tmp_path):
    s, bodies, text = tries(tmp_path, [FIX, BREAK, SLOW], 12)
    assert "a + b if" in text and s["parsed"][0] == "fail" and "out of time" in s["final_message"] and len(bodies) == 3


def test_a_failed_try_is_followed_by_a_fresh_one(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_SECOND_TRY_S", "3")
    s, bodies, text = tries(tmp_path, [reply("echo x > scratch.py"), SLOW, FIX, reply(text="fixed")], 14)
    again = bodies[2]["messages"]
    assert "a + b" in text and "fixed" in s["final_message"] and "out of time, and no source file had changed" in again[1]["content"]
    assert not (tmp_path / "repo/scratch.py").exists() and len(again) == len(bodies[0]["messages"])


def test_the_better_try_is_kept(tmp_path, monkeypatch):
    monkeypatch.setenv("LANE_AGENT_SECOND_TRY_S", "3")
    s, bodies, text = tries(tmp_path, [FIX, SLOW, SLOW], 14)
    assert "a + b" in text and len(bodies) == 3


def test_a_lane_that_only_writes_scratch_files_is_told_to_edit_the_source(tmp_path):
    steps = [reply(f"echo {i} > scratch{i}.py") for i in range(32)] + [FIX, reply(text="fixed")]
    _, bodies, repo = drive(tmp_path, steps, args=TASK, files=CODE)
    told = [i for i, b in enumerate(bodies) if "no source file has changed yet" in last(b)]
    assert told == [20, 30] and "a + b" in (repo / "pkg/calc.py").read_text()


def test_code_that_does_not_build_is_handed_back_once(tmp_path):
    files = {"go.mod": "module x\n\ngo 1.21\n", "pkg/calc.go": "package pkg\n\nfunc Add(a, b int) int { return a - b }\n", "pkg/calc.py": ""}
    bad = reply(tool="Edit", file_path="pkg/calc.go", old_string="a - b", new_string="a + c")
    good = reply(tool="Edit", file_path="pkg/calc.go", old_string="a + c", new_string="a + b")
    s, bodies, repo = drive(tmp_path, [bad, reply(text="done"), good, reply(text="fixed")], args=("--task", "Add in pkg/calc.go subtracts", "--time", "50"), files=files)
    assert "does not build" in last(bodies[2]) and "undefined: c" in last(bodies[2]) and "a + b" in (repo / "pkg/calc.go").read_text() and "fixed" in s["final_message"]
