"""Tests of the pi-lanes MCP server.

Unit tests of the row, event, role and write-policy logic run locally without Modal credentials
(they import lanes.py, which needs the modal package installed):

  python3 -m pytest -q lanes_test.py

End-to-end tests run as Modal client functions against the deployed server:

  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- \
      run lanes_test.py::branches --url https://oaustegard--pi-lanes-front.us-east.modal.run
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- \
      run lanes_test.py::feedback --url https://oaustegard--pi-lanes-front.us-east.modal.run

`feedback` starts a lane that must fail, checks that get_task shows its stderr, tool calls, stop
reason, check tail and event log, then runs review and test roles against it.
(`main` predates start_tasks and calls the removed start_task tool.)
"""
import json
import os
import re
from pathlib import Path

import modal

app = modal.App("pi-lanes-test")
image = modal.Image.debian_slim(python_version="3.12").apt_install("git").pip_install("aiohttp")

TASKS = [
    # empty repo: write code and a test, run it
    ("", "", ("Create a Python module slug.py with a function slugify(text) that lowercases, strips accents, "
              "and joins words with single hyphens. Add test_slug.py with pytest tests covering accents, "
              "punctuation and repeated spaces. Run pytest and fix anything that fails.")),
    # real repo, read and edit
    ("https://github.com/psf/requests", "v2.32.3",
     ("In src/requests/sessions.py, find where a 303 redirect changes the request method. Add a short "
      "comment above that code explaining the rule from RFC 7231 section 6.4.4. Change nothing else.")),
    ("https://github.com/pallets/itsdangerous", "",
     ("Read the package and add a section to README.md titled 'Choosing a signer' that explains in under "
      "120 words when to use Signer, TimestampSigner and URLSafeSerializer. Change nothing else.")),
]


@app.function(image=image, timeout=3600, secrets=[modal.Secret.from_name("pi-lanes-auth")])
async def run(url: str, lanes: int) -> dict:
    import asyncio
    import time

    import aiohttp

    hdr = {"Authorization": f"Bearer {os.environ['PI_LANES_TOKEN']}",
           "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    rid = iter(range(1, 10**9))

    async def call(s, name, args):
        body = {"jsonrpc": "2.0", "id": next(rid), "method": "tools/call", "params": {"name": name, "arguments": args}}
        async with s.post(f"{url}/mcp", json=body, headers=hdr) as r:
            txt = await r.text()
            if r.status != 200:
                raise RuntimeError(f"{name}: HTTP {r.status}: {txt[:500]}")
        msg = json.loads(txt)
        if "error" in msg:
            raise RuntimeError(f"{name}: {msg['error']}")
        return json.loads(msg["result"]["content"][0]["text"])

    t0 = time.time()
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=1800)) as s:
        init = {"jsonrpc": "2.0", "id": 0, "method": "initialize", "params": {
            "protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "lanes-test", "version": "0"}}}
        async with s.post(f"{url}/mcp", json=init, headers=hdr) as r:
            print("initialize", r.status, (await r.text())[:200], round(time.time() - t0, 1), flush=True)
        jobs = []
        for i in range(lanes):
            repo, ref, task = TASKS[i % len(TASKS)]
            jobs.append((i, await call(s, "start_task", {"task": task, "repo": repo, "ref": ref})))
        print("started", [j["job_id"] for _, j in jobs], round(time.time() - t0, 1), flush=True)

        async def poll(i, job):
            while True:
                r = await call(s, "get_task", {"job_id": job["job_id"], "wait_s": 50})
                if r.get("status") not in ("queued", "running"):
                    print("done", i, r.get("status"), r.get("seconds"), r.get("turns"), r.get("tool_calls"), flush=True)
                    return r

        results = await asyncio.gather(*[poll(i, j) for i, j in jobs])
    return {"lanes": lanes, "wall_s": round(time.time() - t0, 1), "results": results}


@app.local_entrypoint()
def main(url: str, lanes: int = 3):
    res = run.remote(url, lanes)
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/lanes_test.json", "w") as f:
        json.dump(res, f, indent=1)
    for r in res["results"]:
        print(r.get("status"), r.get("seconds"), r.get("turns"), r.get("tool_calls"), (r.get("final_message") or "")[:200])


@app.function(image=image, timeout=3600, secrets=[modal.Secret.from_name("pi-lanes-auth")])
async def run_branches(url: str, attempts: int) -> dict:
    """Branch mode: a sandbox repo with a failing test, `attempts` lanes on one task, plus one
    public-repo task that cannot be pushed (its diff should come back inline). Records the
    characters the caller sends (a proxy for its output tokens) and receives."""
    import time

    import aiohttp

    hdr = {"Authorization": f"Bearer {os.environ['PI_LANES_TOKEN']}",
           "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
    sent = received = 0

    async def call(s, name, args):
        nonlocal sent, received
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}
        sent += len(json.dumps(args))
        async with s.post(f"{url}/mcp", json=body, headers=hdr) as r:
            txt = await r.text()
        text = json.loads(txt)["result"]["content"][0]["text"]
        received += len(text)
        return json.loads(text)

    t0 = time.time()
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=1800)) as s:
        sb = await call(s, "sandbox_repo", {})
        a = await call(s, "start_tasks", {"repo": sb["repo"], "ref": "main", "attempts": attempts,
                                          "check": "python3 -m pytest -q",
                                          "tasks": ["make test_mean pass",
                                                    "only add a one-line comment at the top of calc.py; change no code"]})
        b = await call(s, "start_tasks", {"repo": "https://github.com/psf/requests", "ref": "v2.32.3",
                                          "tasks": ["add a one-line docstring to the hooks.default_hooks function"]})
        ids = a["job_ids"] + b["job_ids"]
        print("started", ids, round(time.time() - t0, 1), flush=True)
        done, polls = {}, 0
        while len(done) < len(ids):
            w = await call(s, "wait_all", {"job_ids": [j for j in ids if j not in done], "wait_s": 50})
            polls += 1
            for row in w["done"]:
                done[row["job_id"]] = row
                print("done", json.dumps(row)[:300], flush=True)
        # fetch the requests lane's bundle into a fresh clone, as a caller would
        import subprocess

        rq = next(r for r in done.values() if "hooks.py" in " ".join(r.get("files", [])))
        verify = {"row_has_fetch": "fetch" in rq}
        if "fetch" in rq:
            subprocess.run(["git", "clone", "-q", "--depth", "1", "--branch", "v2.32.3",  # noqa: ASYNC221 -- test client
                            "https://github.com/psf/requests", "/tmp/rq"], check=True)
            async with s.get(f"{url}/bundle/{rq['job_id']}", headers=hdr) as r:
                data = await r.read()
            Path("/tmp/b.bundle").write_bytes(data)
            br = rq["branch"]
            f = subprocess.run(["git", "-C", "/tmp/rq", "fetch", "-q", "/tmp/b.bundle", f"{br}:{br}"],  # noqa: ASYNC221
                               capture_output=True, text=True, check=False)
            d = subprocess.run(["git", "-C", "/tmp/rq", "diff", "--stat", "HEAD", br],  # noqa: ASYNC221
                               capture_output=True, text=True, check=False)
            verify |= {"bundle_bytes": len(data), "fetch_rc": f.returncode, "fetch_err": f.stderr[-300:],
                       "diffstat": d.stdout.strip()}
        print("verify", verify, flush=True)
    return {"wall_s": round(time.time() - t0, 1), "polls": polls, "caller_sent_chars": sent,
            "caller_received_chars": received, "rows": list(done.values()), "verify": verify}


@app.local_entrypoint()
def branches(url: str, attempts: int = 3):
    res = run_branches.remote(url, attempts)
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/branches_test.json", "w") as f:
        json.dump(res, f, indent=1)
    print({k: res[k] for k in ("wall_s", "polls", "caller_sent_chars", "caller_received_chars")})


FEEDBACK_KEYS = ("exit_code", "stderr_tail", "last_tool_error", "tool_calls", "stop_reason", "check_tail", "log")


@app.function(image=image, timeout=3600, secrets=[modal.Secret.from_name("pi-lanes-auth")])
async def run_feedback(url: str) -> dict:
    """A lane that fails on purpose (its check always exits 3 after printing 25 lines), then a
    review lane and a test lane that read its commit. Returns the rows and a list of problems."""
    import time

    import aiohttp

    hdr = {"Authorization": f"Bearer {os.environ['PI_LANES_TOKEN']}",
           "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}

    async def call(s, name, args):
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": name, "arguments": args}}
        async with s.post(f"{url}/mcp", json=body, headers=hdr) as r:
            txt = await r.text()
        return json.loads(json.loads(txt)["result"]["content"][0]["text"])

    async def wait(s, ids):
        done = {}
        while len(done) < len(ids):
            w = await call(s, "wait_all", {"job_ids": [j for j in ids if j not in done], "wait_s": 50})
            done |= {r["job_id"]: r for r in w["done"]}
        return done

    problems = []
    t0 = time.time()
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=3000)) as s:
        sb = await call(s, "sandbox_repo", {})
        check = "for i in $(seq 1 25); do echo check line $i; done; echo deliberate failure >&2; exit 3"
        a = await call(s, "start_tasks", {"repo": sb["repo"], "ref": "main", "check": check,
                                          "tasks": ["make test_mean in test_calc.py pass by fixing calc.py"]})
        fail_id = a["job_ids"][0]
        rows = await wait(s, [fail_id])
        full = await call(s, "get_task", {"job_id": fail_id})
        for k in FEEDBACK_KEYS:
            if k not in full:
                problems.append(f"get_task lacks {k}")
        if full.get("result") != "fail":
            problems.append(f"result {full.get('result')} for a check that exits 3")
        if "check line 25" not in full.get("check_tail", "") or "check line 7" not in full.get("check_tail", ""):
            problems.append("check_tail does not hold the last 20 lines")
        if "check line 6\n" in full.get("check_tail", "") + "\n":
            problems.append("check_tail holds more than 20 lines")
        if not full.get("tool_calls"):
            problems.append("no tool calls recorded")
        if "fail" in rows and "stderr_tail" not in rows[fail_id]:
            problems.append("wait_all row of a failed lane lacks stderr_tail")
        async with s.get(f"{url}/log/{fail_id}", headers=hdr) as r:
            log = (await r.text()).splitlines() if r.status == 200 else []
        if not log:
            problems.append("no event log at /log/<job_id>")
        else:
            last = json.loads(log[-1])
            if last.get("type") != "pi_lanes_harness" or "deliberate failure" not in last.get("check_output", ""):
                problems.append(f"log does not end with the harness record: {log[-1][:200]}")
            if not any('"message_end"' in ln for ln in log):
                problems.append("log has no message_end events")

        follow = []
        if full.get("branch"):
            r = await call(s, "start_tasks", {"repo": "", "role": "review", "target": fail_id,
                                              "tasks": ["review the change to calc.py for correctness"]})
            t = await call(s, "start_tasks", {"repo": "", "role": "test", "target": fail_id,
                                              "check": "python3 -m pytest -q",
                                              "tasks": ["add tests for mean() of one number and of negative numbers"]})
            follow = r.get("job_ids", []) + t.get("job_ids", [])
            if len(follow) != 2:
                problems.append(f"role lanes did not start: {r} {t}")
        else:
            problems.append("the failing lane left no commit, so the role lanes were not run")
        roles = await wait(s, follow) if follow else {}
        for jid in list(roles):
            full_r = await call(s, "get_task", {"job_id": jid})
            roles[jid] = full_r
            tools = set(full_r.get("tool_calls") or {})
            if full_r.get("role") == "review":
                if tools & {"edit", "write"}:
                    problems.append(f"review lane used {tools}")
                if full_r.get("branch") or not full_r.get("report"):
                    problems.append("review lane made a commit or no report")
            if full_r.get("role") == "test":
                import re as _re
                bad = [f for f in full_r.get("files", []) if not _re.search(r"(^|/)test_[^/]*$|(^|/)tests?/", f)]
                if bad:
                    problems.append(f"test lane committed non-test files {bad}")
    return {"wall_s": round(time.time() - t0, 1), "failing": full, "roles": roles, "problems": problems}


@app.local_entrypoint()
def feedback(url: str):
    res = run_feedback.remote(url)
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/feedback_test.json", "w") as f:
        json.dump(res, f, indent=1)
    f = res["failing"]
    print({k: f.get(k) for k in ("result", "exit_code", "stop_reason", "stop_reasons", "tool_calls", "tool_errors")})
    print("stderr_tail:", (f.get("stderr_tail") or "")[-300:])
    print("problems:", res["problems"] or "none")
    if res["problems"]:
        raise SystemExit(1)


# ---- local unit tests: python3 -m pytest -q lanes_test.py ----

def _ev(**kw):
    return json.dumps(kw)


def test_summarize_events_records_stops_errors_and_tools():
    import lanes

    lines = [
        _ev(type="session", version=3),
        _ev(type="tool_execution_end", toolName="read", isError=False, result={"content": []}),
        _ev(type="message_end", message={"role": "assistant", "stopReason": "toolUse", "usage": {"input": 10, "output": 5},
                                         "content": [{"type": "text", "text": "looking"}]}),
        _ev(type="turn_end"),
        _ev(type="tool_execution_end", toolName="write", isError=True,
            result={"content": [{"type": "text", "text": "Validation failed: content is required"}]}),
        _ev(type="message_end", message={"role": "assistant", "stopReason": "length",
                                         "usage": {"input": 20, "output": 32768},
                                         "content": [{"type": "toolCall", "name": "write"}]}),
        _ev(type="turn_end"),
        _ev(type="compaction_end", reason="overflow", aborted=False),
        _ev(type="message_end", message={"role": "assistant", "stopReason": "error", "errorMessage": "400 context too long",
                                         "content": []}),
        "not json",
        "[1, 2]",
    ]
    s = lanes.summarize_events(lines)
    assert s["turns"] == 2
    assert s["tool_calls"] == {"read": 1, "write": 1}
    assert s["tool_errors"] == {"write": 1}
    assert s["last_tool_error"] == "write: Validation failed: content is required"
    assert s["stop_reason"] == "error" and s["error_message"] == "400 context too long"
    assert s["stop_reasons"] == {"toolUse": 1, "length": 1, "error": 1}
    assert s["compactions"] == 1
    assert s["usage"] == {"input": 30, "cacheRead": 0, "output": 32773}
    assert s["final_message"] == "looking"


def test_summarize_events_failed_retry_sets_error():
    import lanes

    s = lanes.summarize_events([_ev(type="message_end", message={"role": "assistant", "stopReason": "stop", "content": []}),
                                _ev(type="auto_retry_end", success=False, finalError="503")])
    assert s["error_message"] == "retries failed: 503" and s["final_message"] == ""


def test_tail_keeps_last_20_lines_capped():
    import lanes

    text = "\n".join(f"line {i}" for i in range(1, 31)) + "\n"
    t = lanes.tail(text)
    assert t.splitlines()[0] == "line 11" and t.splitlines()[-1] == "line 30"
    assert len(lanes.tail("x" * 5000)) == 1500
    assert lanes.tail("") == "" and lanes.tail(None) == ""


def _failed_job(**kw):
    return {"status": "done", "role": "implement", "result": "fail", "summary": "", "check_tail": "a\nb\nNode.js v22.24.0",
            "exit_code": 0, "stop_reason": "length", "stop_reasons": {"toolUse": 5, "length": 1},
            "tool_calls": {"read": 4, "write": 1}, "tool_errors": {"write": 1}, "last_tool_error": "write: cut off",
            "stderr_tail": "Warning: x", "final_message": "", "usage": {"input": 1, "output": 2}, "turns": 6,
            "compactions": 0, "files": [], "branch": None, "log_bytes": 100, "seconds": 3.0} | kw


def test_row_of_failed_lane_carries_diagnostics():
    import lanes

    r = lanes.row("0123456789ab", _failed_job(), "https://h")
    for k in ("stop_reason", "stop_reasons", "tool_calls", "tool_errors", "exit_code", "stderr_tail",
              "last_tool_error", "usage", "turns", "log"):
        assert k in r, k
    assert r["check_tail"].endswith("Node.js v22.24.0") and r["check_tail"].startswith("a\n")
    assert "compactions" not in r
    assert r["log"].endswith("https://h/log/0123456789ab") and "$PI_LANES_TOKEN" in r["log"]


def test_row_of_passing_lane_stays_compact():
    import lanes

    job = _failed_job(result="pass", stop_reason="stop", final_message="RESULT: pass - ok", check_tail="x\n1 passed",
                      exit_code=0, branch="lanes/0123456789ab")
    r = lanes.row("0123456789ab", job, "https://h")
    assert "stderr_tail" not in r and "last_tool_error" not in r
    assert r["check_tail"] == "1 passed" and "fetch" in r
    full = lanes.row("0123456789ab", job | {"stderr_tail": ""}, "https://h", full=True)
    assert full["stderr_tail"] == "" and full["exit_code"] == 0 and full["final_message"] == "RESULT: pass - ok"
    assert full["check_tail"] == "x\n1 passed"


def test_row_of_read_only_role_has_report_not_final_message():
    import lanes

    job = _failed_job(role="review", result="pass", stop_reason="stop", final_message="finding\nRESULT: pass - fine")
    r = lanes.row("0123456789ab", job, "https://h", full=True)
    assert r["report"].endswith("RESULT: pass - fine") and "final_message" not in r and r["role"] == "review"


def test_token_budget_invariants():
    import lanes

    model = json.loads(lanes.MODELS_JSON)["providers"]["lane"]["models"][0]
    reserve = json.loads(lanes.SETTINGS_JSON)["compaction"]["reserveTokens"]
    assert model["maxTokens"] == lanes.MAX_OUT > 16384
    assert reserve > lanes.MAX_OUT  # else a request can exceed the context window before compaction
    assert model["contextWindow"] - reserve > 65536
    assert str(lanes.MAX_OUT) in lanes.PARTS_RULE and str(lanes.MAX_OUT) in lanes.INSTRUCTIONS


def test_roles_tools_and_templates():
    import lanes

    assert set(lanes.ROLES) == {"implement", "test", "review", "security", "ideate"}
    for name, r in lanes.ROLES.items():
        tools = set(r["tools"].split(","))
        assert {"read", "bash", "grep", "find", "ls"} <= tools, name
        assert r["writes"] in ("all", "tests", "none"), name
        assert ("edit" in tools or "write" in tools) == (r["writes"] != "none"), name
        assert "{task}" in r["template"] and "{context}" in r["template"], name
        assert "RESULT:" in r["template"], name
    p = lanes.build_prompt("review", "check {weird} braces", "The work to read is lane x.")
    assert "Task: check {weird} braces" in p and "The work to read is lane x." in p and "{context}" not in p
    assert "{context}" not in lanes.build_prompt("implement", "t") and "Task: t" in lanes.build_prompt("implement", "t")


def test_is_test_path():
    import lanes

    yes = ["tests/test_a.py", "test_calc.py", "pkg/tests/x.py", "a/b_test.go", "src/x.test.ts", "web/a.spec.js",
           "__tests__/a.js", "conftest.py", "src/FooTest.java", "spec/a_spec.rb"]
    no = ["calc.py", "src/testing.py", "contest.py", "README.md", "src/latest.py", "attest/x.py"]
    assert [p for p in yes if not lanes.is_test_path(p)] == []
    assert [p for p in no if lanes.is_test_path(p)] == []


def test_resolve_target():
    import lanes

    lane = {"status": "done", "repo": "https://github.com/o/r", "branch": "lanes/0123456789ab", "base_sha": "f" * 40}
    f, e = lanes.resolve_target("0123456789ab", "", "", lambda _: lane)
    assert e is None and f["repo"] == lane["repo"] and f["ref"] == "f" * 40
    assert f["target_bundle"] == "/bundles/0123456789ab.bundle" and f["target_branch"] == "lanes/0123456789ab"
    assert lanes.resolve_target("0123456789ab", "", "", lambda _: None)[1].startswith("unknown target")
    assert "no commit" in lanes.resolve_target("0123456789ab", "", "", lambda _: lane | {"branch": None})[1]
    assert "empty repository" in lanes.resolve_target("0123456789ab", "", "", lambda _: lane | {"repo": ""})[1]
    assert lanes.resolve_target("wip/x", "https://github.com/o/r", "main", None) == (
        {"target": "wip/x", "repo": "https://github.com/o/r", "ref": "main"}, None)
    assert lanes.resolve_target("wip/x", "", "", None)[0] is None
    assert lanes.resolve_target("", "r", "", None) == ({}, None)


def _repo(tmp_path):
    import subprocess

    d = tmp_path / "r"
    d.mkdir()
    for name, body in {"calc.py": "a\n", "old.py": "o\n", "gone.py": "g\n", "test_calc.py": "t\n"}.items():
        (d / name).write_text(body)
    for cmd in (["init", "-q"], ["add", "-A"], ["-c", "user.email=a@b", "-c", "user.name=a", "commit", "-q", "-m", "s"]):
        subprocess.run(["git", *cmd], cwd=d, check=True)
    (d / "calc.py").write_text("changed\n")
    (d / "new.py").write_text("n\n")
    (d / "old.py").rename(d / "renamed.py")
    (d / "gone.py").unlink()
    (d / "test_calc.py").write_text("t2\n")
    (d / "tests").mkdir()
    (d / "tests" / "test_new.py").write_text("n\n")
    return d


async def _git(*args, cwd=None):
    import asyncio

    p = await asyncio.create_subprocess_exec("git", *args, cwd=cwd, stdout=asyncio.subprocess.PIPE,
                                             stderr=asyncio.subprocess.STDOUT)
    out, _ = await p.communicate()
    return p.returncode, out.decode()


def test_enforce_writes_tests_reverts_outside_test_paths(tmp_path):
    import asyncio
    import subprocess

    import lanes

    d = _repo(tmp_path)
    got = asyncio.run(lanes.enforce_writes(_git, str(d), "tests"))
    assert sorted(got["reverted"]) == ["calc.py", "gone.py", "new.py", "old.py", "renamed.py"]
    staged = subprocess.run(["git", "diff", "--cached", "--name-only"], cwd=d, capture_output=True, text=True).stdout.split()
    assert sorted(staged) == ["test_calc.py", "tests/test_new.py"]
    assert (d / "calc.py").read_text() == "a\n" and (d / "old.py").exists() and (d / "gone.py").exists()
    assert not (d / "new.py").exists() and not (d / "renamed.py").exists()


def test_enforce_writes_none_discards_everything(tmp_path):
    import asyncio
    import subprocess

    import lanes

    d = _repo(tmp_path)
    got = asyncio.run(lanes.enforce_writes(_git, str(d), "none"))
    assert "calc.py" in got["stray_files"] and "tests/test_new.py" in got["stray_files"]
    st = subprocess.run(["git", "status", "--porcelain"], cwd=d, capture_output=True, text=True).stdout
    assert st == ""
    assert asyncio.run(lanes.enforce_writes(_git, str(d), "none")) == {}
    assert asyncio.run(lanes.enforce_writes(_git, str(d), "all")) == {}


def test_write_log_ends_with_harness_record(tmp_path, monkeypatch):
    import lanes

    monkeypatch.setattr(lanes, "LOGS", str(tmp_path))
    out = (_ev(type="message_update", d="x" * 50) + "\n" + _ev(type="message_end", message={}) + "\n").encode()
    n = lanes.write_log("0123456789ab", out, b"boom on stderr", "check said no", {"role": "test", "exit_code": 1})
    lines = (tmp_path / "0123456789ab.jsonl").read_text().splitlines()
    assert n == (tmp_path / "0123456789ab.jsonl").stat().st_size and len(lines) == 3
    last = json.loads(lines[-1])
    assert last["type"] == "pi_lanes_harness" and last["stderr"] == "boom on stderr"
    assert last["check_output"] == "check said no" and last["exit_code"] == 1
    monkeypatch.setattr(lanes, "MAX_LOG", 60)  # over the cap, the deltas go first
    lanes.write_log("0123456789ab", out, b"", "", {})
    lines = (tmp_path / "0123456789ab.jsonl").read_text().splitlines()
    assert [json.loads(ln)["type"] for ln in lines] == ["message_end", "pi_lanes_harness"]


def test_write_log_cut_keeps_whole_lines(tmp_path, monkeypatch):
    import lanes

    monkeypatch.setattr(lanes, "LOGS", str(tmp_path))
    monkeypatch.setattr(lanes, "MAX_LOG", 100)
    out = "".join(_ev(type="tool_execution_end", n=i) + "\n" for i in range(20)).encode()
    lanes.write_log("0123456789ab", out, b"", "", {})
    lines = (tmp_path / "0123456789ab.jsonl").read_text().splitlines()
    assert all(json.loads(ln) for ln in lines) and json.loads(lines[-2])["n"] == 19


def test_settings_json_parses_with_thinking_budgets():
    import lanes

    s = json.loads(lanes.SETTINGS_JSON)
    assert s["thinkingBudgets"]["medium"] == lanes.THINK_BUDGET < lanes.MAX_OUT
    assert json.loads(lanes.MODELS_JSON)["providers"]["lane"]["models"][0]["compat"][
        "thinkingTokenBudgetField"] == "thinking_token_budget"


def test_extension_with_real_pi(tmp_path):
    """Run the real pi CLI with pi_ext/lane_ext.js against pi_ext/fake_server.py's scripted replies:
    a reply cut off in thinking, an empty reply, then read, edit and write calls with other harnesses' argument
    names, then a final message without the RESULT line, then one with it."""
    import shutil
    import socket
    import subprocess
    import sys
    import time

    import pytest

    import lanes

    if not shutil.which("pi"):
        pytest.skip("pi is not installed (npm install -g @earendil-works/pi-coding-agent@1.10.0)")
    here = Path(__file__).resolve().parent
    with socket.socket() as so:
        so.bind(("127.0.0.1", 0))
        port = so.getsockname()[1]
    reqs = tmp_path / "requests.jsonl"
    srv = subprocess.Popen([sys.executable, str(here / "pi_ext" / "fake_server.py"), str(port), str(reqs)])
    try:
        agent = tmp_path / "agent"
        agent.mkdir()
        (agent / "models.json").write_text(lanes.MODELS_JSON.replace("127.0.0.1:8000", f"127.0.0.1:{port}"))
        (agent / "settings.json").write_text(lanes.SETTINGS_JSON)
        work = tmp_path / "repo"
        work.mkdir()
        (work / "a.txt").write_text("hello world\n")
        time.sleep(0.5)
        env = {"PATH": os.environ["PATH"], "HOME": str(tmp_path), "PI_CODING_AGENT_DIR": str(agent)}
        p = subprocess.run(["pi", "--mode", "json", "--no-session", "-e", str(here / "pi_ext" / "lane_ext.js"),
                            "--provider", "lane", "--model", "nemotron-cascade-3", "--thinking", "medium",
                            "--tools", lanes.WRITE_TOOLS, "do the task"],
                           cwd=work, env=env, capture_output=True, text=True, timeout=120)
    finally:
        srv.kill()
    assert p.returncode == 0, p.stderr[-2000:]
    s = lanes.summarize_events(p.stdout.splitlines())
    bodies = [json.loads(ln) for ln in reqs.read_text().splitlines()]
    assert len(bodies) == 7, (len(bodies), s, p.stderr[-1500:])
    assert all(b.get("thinking_token_budget") == lanes.THINK_BUDGET for b in bodies), bodies[0].keys()
    assert all(b.get("max_tokens") == lanes.MAX_OUT for b in bodies)
    second = json.dumps(bodies[1]["messages"])
    assert "planning the whole thing" not in second and "ran out of tokens" in second
    assert (work / "a.txt").read_text() == "bye world\n" and (work / "b.txt").read_text() == "new file\n"
    assert not s["tool_errors"], s
    third = json.dumps(bodies[2]["messages"])
    assert "a plan" in third and "your reply had no text and no tool call" in third
    assert "You stopped without the RESULT line" in json.dumps(bodies[6]["messages"])
    assert lanes.parse_result(s["final_message"])[0] == "pass"


def test_run_capturing_keeps_output_of_a_killed_process():
    import asyncio

    import lanes

    async def go(script, timeout):
        p = await asyncio.create_subprocess_exec("bash", "-c", script, stdout=asyncio.subprocess.PIPE,
                                                 stderr=asyncio.subprocess.PIPE, start_new_session=True)
        return await lanes.run_capturing(p, timeout, drain_s=2)

    # killed at its timeout: the lines already written survive, and so does a backgrounded child's pipe
    out, err, timed_out = asyncio.run(go("echo one; echo e >&2; sleep 30 & echo two; sleep 30", 1.5))
    assert timed_out and out.split() == [b"one", b"two"] and err.strip() == b"e"
    out, err, timed_out = asyncio.run(go("echo done", 10))
    assert not timed_out and out.strip() == b"done"


def test_row_of_lane_that_passed_after_timeout_stays_visible():
    import lanes

    job = _failed_job(result="pass", timed_out=True, exit_code=None, stop_reason="toolUse",
                      final_message="RESULT: pass - wrote it", note="passed after timeout: ...",
                      files=["monsters_move.js"], branch="lanes/0123456789ab")
    r = lanes.row("0123456789ab", job, "https://h")
    assert r["result"] == "pass" and r["timed_out"] is True and r["note"].startswith("passed after timeout")
    assert "fetch" in r and not lanes.looks_wrong(job)


def test_lane_cap_is_stated_where_callers_read_it():
    import lanes

    assert lanes.MAX_LANES == 16
    assert f"At most {lanes.MAX_LANES} lanes run" in " ".join(lanes.INSTRUCTIONS.split())
    assert "queued_s" in lanes.KEEP


def test_thinking_level_maps_start_tasks_argument():
    import lanes

    assert lanes.thinking_level(True) == "medium" and lanes.thinking_level(None) == "medium"
    assert lanes.thinking_level(False) == "off"
    assert lanes.thinking_level("LOW") == "low" and lanes.thinking_level("bogus") == "medium"


def test_thinking_caps_named_in_start_tasks_docstring_match_the_agent():
    import inspect

    import lane_agent
    import lanes

    src = " ".join(inspect.getsource(lanes).split())
    medium, low = (lane_agent.parse_thinking(lanes.agent_thinking(x)) for x in ("medium", "low"))
    assert "up to {} tokens in the first reply and after a failure, {} in the others".format(*medium) in src
    assert low == medium and 'true, "medium" or "low" (up to' in src


def test_serve_uses_full_kv_cache_and_card_sampling():
    import lanes

    cmd = " ".join(lanes.SERVE)
    assert "--gpu-memory-utilization" not in cmd  # vLLM 0.35's extensible KV cache sizes itself
    assert '"top_p": 0.95' in cmd and "--enable-prompt-tokens-details" in cmd
    assert lanes.MODEL in lanes.WEIGHTS and lanes.WEIGHTS[lanes.MODEL][0] in lanes.SERVE


def test_lane_timeout_default_is_one_hour_everywhere():
    import inspect
    import lanes

    src = inspect.getsource(lanes)
    assert lanes.LANE_TIMEOUT_S == 3600
    assert "timeout_s: int = LANE_TIMEOUT_S" in src and 'spec.get("timeout_s", LANE_TIMEOUT_S)' in src
    assert "(default 3600)" in src  # the start_tasks docstring callers read


def test_gate_and_team_with_real_pi(tmp_path):
    """A lane that claims success while the gate fails is sent back with the gate's output; unread mail
    reaches it in a tool result; it can mail a teammate and save a note."""
    import shutil
    import socket
    import subprocess
    import sys
    import time

    import pytest

    import lanes

    if not shutil.which("pi"):
        pytest.skip("pi is not installed (npm install -g @earendil-works/pi-coding-agent@1.10.0)")
    here = Path(__file__).resolve().parent
    script = [
        {"text": "RESULT: pass - nothing to do", "finish": "stop"},
        {"call": ["edit", {"path": "a.txt", "oldText": "hello", "newText": "bye"}], "finish": "tool_calls"},
        {"call": ["mail_send", {"to": "tester", "text": "a.txt now says bye"}], "finish": "tool_calls"},
        {"call": ["remember", {"note": "the gate greps a.txt"}], "finish": "tool_calls"},
        {"text": "RESULT: pass - fixed", "finish": "stop"},
    ]
    (tmp_path / "script.json").write_text(json.dumps(script))
    teamdir = tmp_path / "team"
    (teamdir / "mail").mkdir(parents=True)
    (teamdir / "mail" / "tester.jsonl").write_text("")
    (teamdir / "mail" / "builder.jsonl").write_text(json.dumps({"from": "tester", "text": "use the word bye"}) + "\n")
    with socket.socket() as so:
        so.bind(("127.0.0.1", 0))
        port = so.getsockname()[1]
    reqs = tmp_path / "requests.jsonl"
    srv = subprocess.Popen([sys.executable, str(here / "pi_ext" / "fake_server.py"), str(port), str(reqs),
                            str(tmp_path / "script.json")])
    try:
        agent = tmp_path / "agent"
        agent.mkdir()
        (agent / "models.json").write_text(lanes.MODELS_JSON.replace("127.0.0.1:8000", f"127.0.0.1:{port}"))
        (agent / "settings.json").write_text(lanes.SETTINGS_JSON)
        work = tmp_path / "repo"
        work.mkdir()
        (work / "a.txt").write_text("hello world\n")
        time.sleep(0.5)
        env = {"PATH": os.environ["PATH"], "HOME": str(tmp_path), "PI_CODING_AGENT_DIR": str(agent),
               "PI_LANES_GATE": "grep -q bye a.txt || { echo 'a.txt still says hello'; exit 1; }",
               "PI_LANES_TEAM_DIR": str(teamdir), "PI_LANES_NAME": "builder"}
        p = subprocess.run(["pi", "--mode", "json", "--no-session", "-e", str(here / "pi_ext" / "lane_ext.js"),
                            "--provider", "lane", "--model", "nemotron-cascade-3", "--thinking", "medium",
                            "--tools", lanes.WRITE_TOOLS + ",mail_send,remember", "do the task"],
                           cwd=work, env=env, capture_output=True, text=True, timeout=120)
    finally:
        srv.kill()
    assert p.returncode == 0, p.stderr[-2000:]
    bodies = [json.loads(ln) for ln in reqs.read_text().splitlines()]
    s = lanes.summarize_events(p.stdout.splitlines())
    assert len(bodies) == 5, (len(bodies), s, p.stderr[-1500:])
    assert not s["tool_errors"], s
    assert "a.txt still says hello" in json.dumps(bodies[1]["messages"])
    assert "You are lane 'builder'" in json.dumps(bodies[0]["messages"])
    assert "[mail from tester] use the word bye" in json.dumps(bodies[0]["messages"])
    assert "a.txt now says bye" in (teamdir / "mail" / "tester.jsonl").read_text()
    assert "the gate greps a.txt" in (teamdir / "notes.jsonl").read_text()


def _fake_lanes(results):
    """lane() and save() for ship(): each role returns its next scripted record."""
    seen, saved = [], []

    async def lane(job):
        seen.append(job)
        r = results[job["role"]].pop(0)
        return {"status": "done", "branch": f"lanes/{job['job_id']}", "base_sha": "b" * 40, "sha": "c" * 40,
                "repo": job["repo"], "files": ["a.py"], "diffstat": "1 file changed, 2 insertions(+)",
                "result": "pass"} | r

    async def save(record):
        saved.append(json.loads(json.dumps(record)))

    return lane, save, seen, saved


def _ship(results, **spec):
    import asyncio

    import lanes

    lane, save, seen, saved = _fake_lanes(results)
    base = {"job_id": "0123456789ab", "task": "add f", "repo": "https://x/r.git", "ref": "main", "check": "",
            "attempts": 2, "thinking": True, "timeout_s": 60, "role": "ship", "started": 0.0}
    asyncio.run(lanes.ship(base | spec, lane, save))
    return seen, saved[-1]


def test_ship_gates_implementers_on_the_test_lanes_files_and_picks_the_smallest_pass():
    seen, out = _ship({"test": [{"files": ["tests/test_f.py"], "result": "fail"}],
                       "implement": [{"diffstat": "1 file changed, 90 insertions(+)"}, {}], "review": [{}]})
    impl = seen[1]
    assert impl["target_bundle"].endswith(f"{seen[0]['job_id']}.bundle")
    assert impl["gate"] == f"git checkout -q {'c' * 40} -- tests/test_f.py && python -m pytest -q tests/test_f.py"
    assert out["winner"] == seen[2]["job_id"] and out["branch"] == f"lanes/{seen[2]['job_id']}"
    assert out["result"] == "pass" and len(seen) == 4 and {j["team"] for j in seen} == {"0123456789ab"}


def test_ship_runs_one_fix_lane_after_a_failing_review():
    seen, out = _ship({"test": [{"files": ["tests/test_f.py"]}], "implement": [{}, {}],
                       "review": [{"result": "fail", "final_message": "a.py:1 wrong"}]}, attempts=1, check="make t")
    fix = seen[3]
    assert "a.py:1 wrong" in fix["task"] and fix["gate"].endswith("&& { make t; }")
    assert out["winner"] == fix["job_id"]


def test_ship_reports_when_no_implementer_passes():
    seen, out = _ship({"test": [{}], "implement": [{"result": "fail"}, {"result": "fail"}]})
    assert out["status"] == "error" and out["result"] == "fail" and len(seen) == 3


FAKE_PI = r'''#!/usr/bin/env python3
import json, os, sys
prompt = sys.argv[-1]
if "Write acceptance tests" in prompt:
    os.makedirs("tests", exist_ok=True)
    open("tests/test_f.py", "w").write("from f import f\n\ndef test_f():\n    assert f() == 1\n")
    final = "RESULT: fail - there is no f yet"
elif "You are reviewing" in prompt:
    final = "f.py:1 should say why\nRESULT: fail - one problem"
elif "A reviewer found" in prompt:
    open("f.py", "a").write("# why\n")
    final = "RESULT: pass - fixed"
else:
    open("f.py", "w").write("def f():\n    return 1\n")
    # commits although told not to, as real lanes did: the work must still reach the bundle
    os.system("git add -A && git -c user.email=l@l -c user.name=l commit -qm mine")
    final = "RESULT: pass - done"
print(json.dumps({"type": "message_end", "message": {"role": "assistant", "stopReason": "stop",
                                                     "content": [{"type": "text", "text": final}]}}))
'''


def test_ship_chains_real_lanes_over_git(tmp_path, monkeypatch):
    """run_ship with the real run_job and real git, and a stub pi: the review and fix lanes build on
    commits that exist only in bundles, and the winner's bundle alone gives the caller the whole change."""
    import asyncio
    import shutil
    import subprocess
    from types import SimpleNamespace

    import lanes

    def git(*args, cwd):
        return subprocess.run(["git", "-c", "user.email=t@t", "-c", "user.name=t", *args], cwd=cwd, check=True,
                              capture_output=True, text=True).stdout

    origin = tmp_path / "origin"
    origin.mkdir()
    git("init", "-q", "-b", "main", cwd=origin)
    (origin / "README.md").write_text("x\n")
    git("add", "-A", cwd=origin)
    git("commit", "-qm", "start", cwd=origin)
    git("branch", "start", cwd=origin)
    (origin / "answer.txt").write_text("the finished solution\n")  # on main only
    git("add", "-A", cwd=origin)
    git("commit", "-qm", "answer", cwd=origin)
    answer = git("rev-parse", "HEAD", cwd=origin).strip()
    seen_by_lanes, users = [], []
    pi_dir = tmp_path / "pi-agent"
    pi_dir.mkdir()
    monkeypatch.setattr(lanes, "PI_DIR", str(pi_dir))
    fake_pi = tmp_path / "pi"
    fake_pi.write_text(FAKE_PI)
    fake_pi.chmod(0o755)

    real_exec = asyncio.create_subprocess_exec

    async def fake_exec(*cmd, **kw):
        # no lane users here, and no login shell: it would source this machine's profile
        agent = cmd[:2] == ("python3", lanes.AGENT)
        if agent:
            users.append((kw["user"], kw["extra_groups"], os.path.dirname(kw["cwd"])))
        for k in ("user", "group", "extra_groups"):
            kw.pop(k, None)
        if cmd[0] == "chown":
            cmd = ("true",)
        elif agent:
            cmd = (str(fake_pi), *cmd[2:])
            seen_by_lanes.append((subprocess.run(["git", "-C", kw["cwd"], "cat-file", "-e", answer]).returncode,
                                  git("remote", cwd=kw["cwd"])))
        elif cmd[:2] == ("bash", "-lc"):
            cmd = ("bash", "-c", cmd[2])
        return await real_exec(*cmd, **kw)

    async def put(key, value):
        rows[key] = value

    rows = {}
    bundles = tmp_path / "bundles"
    bundles.mkdir()
    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_exec)
    monkeypatch.setattr(shutil, "chown", lambda *a, **k: None)
    monkeypatch.setattr(lanes, "BUNDLES", str(bundles))
    monkeypatch.setattr(lanes, "LOGS", str(bundles / "logs"))
    monkeypatch.setattr(lanes, "TEAMS", str(tmp_path / "teams"))
    (tmp_path / "excludes").write_text("__pycache__/\n")  # the worker writes its own at start-up
    monkeypatch.setattr(lanes, "EXCLUDES", str(tmp_path / "excludes"))
    monkeypatch.setattr(lanes, "bundle_vol", SimpleNamespace(commit=lambda: None))
    monkeypatch.setattr(lanes, "jobs_dict", SimpleNamespace(put=SimpleNamespace(aio=put)))
    cls = lanes.Lanes._get_user_cls()

    class Box:
        gh_token = ""
        git = cls.git
        run_job = cls.run_job
        save = cls.save

        def __init__(self):
            self.jobs = {}

    spec = {"job_id": "0123456789ab", "task": "add f", "repo": f"file://{origin}", "ref": "start", "check": "",
            "attempts": 1, "thinking": True, "timeout_s": 60, "role": "ship", "started": 0.0}
    asyncio.run(lanes.ship_on(Box(), spec))
    out = rows["0123456789ab"]
    stages = {name: [rows[j] for j in ids] for name, ids in out["stages"].items()}
    assert [(n, j["status"], j.get("error")) for n, js in stages.items() for j in js] == [
        (n, "done", None) for n in ("test", "implement", "review", "fix")], out
    assert out["result"] == "pass" and out["winner"] == out["stages"]["fix"][0]
    assert len(seen_by_lanes) == 4 and all(rc != 0 and not remotes for rc, remotes in seen_by_lanes), seen_by_lanes
    assert len({u for u, _, _ in users}) == 4 and all(u in lanes.LANE_USERS and g == ["lanes"] for u, g, _ in users)  # ship lanes are a team, users
    assert [j["files"] for j in stages["implement"]] == [["f.py"]], stages["implement"]

    caller = tmp_path / "caller"
    git("clone", "-q", f"file://{origin}", str(caller), cwd=tmp_path)
    git("fetch", "-q", str(bundles / f"{out['winner']}.bundle"), f"{out['branch']}:{out['branch']}", cwd=caller)
    assert git("diff", "--name-only", "origin/start", out["branch"], cwd=caller).split() == ["f.py", "tests/test_f.py"]
    assert git("show", f"{out['branch']}:f.py", cwd=caller).endswith("# why\n")
    row = lanes.row("0123456789ab", out, "https://h")
    assert f"/bundle/{out['winner']}" in row["fetch"] and "stderr_tail" not in row


def test_gate_command_that_would_run_nothing_is_empty():
    import lanes

    assert lanes.gate_command("a" * 40, ["tests/data.json"], "") == ""
    assert lanes.gate_command("a" * 40, ["tests/data.json"], "make t").endswith("&& { make t; }")
    # a caller's check does not replace the test lane's tests: both must pass
    assert "python -m pytest -q tests/test_f.py && { make t; }" in lanes.gate_command("a" * 40, ["tests/test_f.py"], "make t")
    # an existing test the test lane only edited is restored but not run
    cmd = lanes.gate_command("a" * 40, ["run/new_test.mjs", "run/ui_test.mjs"], "", new=["run/new_test.mjs"])
    assert cmd.endswith("-- run/new_test.mjs run/ui_test.mjs && node --test run/new_test.mjs"), cmd


def test_a_job_lost_with_its_container_is_reported_as_an_error():
    import asyncio

    import lanes

    store = {"a": {"status": "running"}, "call:a": "fc-1", "b": {"status": "running"}, "call:b": "fc-2", "c": {"status": "done"},
             "d": {"status": "running"}}  # d was started before call ids were kept

    async def get(k):
        return store.get(k)

    async def put(k, v):
        store[k] = v

    async def outcome(call_id):
        return {"fc-1": "RemoteError('app stopped')", "fc-2": "running"}[call_id]

    for j in "abcd":
        asyncio.run(lanes.settle(j, store[j], get, put, outcome))
    assert store["a"]["status"] == "error" and "app stopped" in store["a"]["error"]
    assert [store[j]["status"] for j in "bcd"] == ["running", "done", "running"]


def test_agent_prompts_carry_the_task_the_check_and_the_roles_rules():
    import lanes

    p = lanes.agent_prompt("implement", "add {x} to y", "CTX", "node t.mjs")
    assert p.rstrip().endswith("add {x} to y\n</task>") and "CTX" in p and "`node t.mjs`" in p and "Do not commit" in p
    q = lanes.agent_prompt("implement", "another task")
    assert "acceptance check" not in q.lower() and "{where}" in q
    for role in set(lanes.ROLES) - {"implement"}:
        p = lanes.agent_prompt(role, "t")
        assert "COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT" in p and not re.search(r"\{[a-z]+\}", p), role
        assert (lanes.ROLES[role]["writes"] == "none") == ("report.md" in p) and "RESULT:" in p, role
    assert [lanes.agent_thinking(t) for t in (None, "medium", False, "off", "high")] == [
        lanes.agent_thinking(True), lanes.agent_thinking(True), "off", "off", "on"]
