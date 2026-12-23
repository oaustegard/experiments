#!/usr/bin/env python3
"""The agent a lane runs: a linear conversation with Cascade-3 and five tools.

- Tools: Read, Edit, Write, Grep and Bash, with Claude Code's names and arguments, one of the harnesses NVIDIA lists
  for this model. `--tools bash` leaves only Bash, as in mini-swe-agent; `--tools read` leaves out Edit and Write.
- Starting context (--task): context_pack.py finds the source and tests the task names. The conversation starts as if the
  model had already read them, so no step is spent on that.
- Thinking (--thinking): "on" has no cap, "off" is the model's instruct mode, and "PLAN:STEP" caps the thinking of a
  reply at PLAN tokens when there is something to work out (the first reply, and after a failure) and at STEP tokens
  otherwise. The server closes the thinking when the cap is spent and the reply goes on from there.
- Tests: after a turn that changed files the caller's check runs (PI_LANES_GATE), or else the tests that cover the
  code, and the outcome is added to the result.
- Fork (--fork PATCHES:CHECKS): where the first edit would be made, the lane asks for that many complete changes and check
  scripts at once. They share the cached conversation, so only their own tokens cost time. Every change runs against every
  check, and the change that most replies and checks agree on is kept (fork() below).
- The end: a reply without a tool call, once files have changed, or the submit command. A failing check, or code that does
  not build, hands the work back. The same command with the same result eight times in a row ends the run.
- Time (--time SECONDS): a first try gets 60% of it. If that ends without a submission, a second one starts from the
  original code with what is left. Each try ends on the best version it had (one that builds and passes the related
  tests, else one that builds), and the better of the two is kept.

It prints one JSON event per line in the shape lanes.summarize_events reads (pi's event names).
Standard library only: python3 lane_agent.py --thinking 4096:1024 --task "TASK" PROMPT
"""
import argparse
import difflib
import hashlib
import json
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import context_pack

URL = os.environ.get("LANE_AGENT_URL", "http://127.0.0.1:8000/v1/chat/completions")
MODEL = os.environ.get("LANE_AGENT_MODEL", "nemotron-cascade-3")
CONTEXT = int(os.environ.get("LANE_AGENT_CONTEXT", "131072"))
MAX_REPLY = int(os.environ.get("LANE_AGENT_MAX_REPLY", "32768"))
CMD_TIMEOUT = int(os.environ.get("LANE_AGENT_CMD_TIMEOUT", "120"))
GATE_TIMEOUT = 300
SLOW_GATE_S = 30          # a check slower than this runs only when the agent submits
MAX_STEPS = 250
T0 = time.time()
REPEAT_WARN, REPEAT_STOP = 3, 8  # the same command with the same output, this many times in a row
SUBMIT = "COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT"
SYSTEM = "You are a helpful assistant that can interact with a computer shell to solve programming tasks."


def tool(name, description, required, **props):
    return {"type": "function", "function": {"name": name, "description": description, "parameters": {
        "type": "object", "required": required.split(), "properties": {k: {"type": t, "description": d} for k, (t, d) in props.items()}}}}


TOOLS = {t["function"]["name"]: t for t in (
    tool("Read", "Read a file, with line numbers.", "file_path", file_path=("string", "Path of the file"),
         offset=("integer", "First line to read"), limit=("integer", "Number of lines to read")),
    tool("Edit", "Replace exact text in a file. old_string must occur exactly once, without line numbers, unless replace_all is true.",
         "file_path old_string new_string", file_path=("string", "Path of the file"), old_string=("string", "The text to replace"),
         new_string=("string", "The text to put in its place"), replace_all=("boolean", "Replace every occurrence")),
    tool("Write", "Create a file, or replace all of its content.", "file_path content", file_path=("string", "Path of the file"),
         content=("string", "The content of the file")),
    tool("Grep", "Search file contents with an extended regular expression. Returns file:line:text.", "pattern",
         pattern=("string", "The regular expression"), path=("string", "File or directory to search"), glob=("string", "Only files like this, for example *.py")),
    tool("Bash", "Run a bash command in the repository.", "command", command=("string", "The command")))}
TOOL_SETS = {"all": "Read Edit Write Grep Bash", "read": "Read Grep Bash", "bash": "Bash"}
# Steps after the last change to the repository. In the first Kaggle comparison a lane spent up to 29 of its 57 steps there,
# debugging its own scratch scripts and rereading a fix that was already right.
CHECKS_SAY, CHECKS_WARN, CHECKS_STOP = 2, 5, 9
# Steps without a change to a source file. Of 20 lanes on fresh bugs, the 17 right ones made their first such change at step 25 or
# earlier; the wrong ones at step 24, at step 32 and never.
EDIT_SAY, EDIT_AGAIN = 20, 10
# It goes in a message of its own: added to a tool result, a lane took it for output of its own script.
EDIT_NOW = """{n} steps and no source file has changed yet; scratch files and tests do not count. Make your best change to the source \
now with Edit, then test it. A wrong first change can be corrected."""
FIRST_TRY, SECOND_TRY_S = 0.6, int(os.environ.get("LANE_AGENT_SECOND_TRY_S", "150"))      # the first try's share of the time; a second one needs at least this many seconds
AGAIN = """

An earlier try at this task ended without a result ({why}). The repository is back in its original state. Keep the change small: \
edit the source early, then test it."""
NOTHING_DONE = "No source file has changed yet. Do the task with tool calls. If the code already does what the task asks, say so again."
REVIEW = """Before this is accepted, compare the change with the task once:

{diff}

Go through the task sentence by sentence. For each condition it states, and each input it mentions, name the line that handles
it. Then run all of them in one Bash command. If one is wrong, fix it. If all are right, reply with one sentence and no tool call."""


ASK_CHANGE = """You have read enough. Make the whole change the task asks for now, with Edit or Write calls, in every file it needs. \
Do not run or test anything. When the change is complete, reply DONE without a tool call."""
DRAFT_REPLIES, CHECK_REPLIES = 6, 3
ASK_SCRIPT = "Now reply with the check script itself, in one ```python block with asserts. No tool call, and no change to the code."
ASK_CHECK = """Do not change the code. Write one Python script that tells whether the task has been done, for running from the top of the \
repository. Use only what the task text states: each example and each condition gets a plain assert with the value the task \
requires, not the value the current code gives. The script must fail on the current code and pass once the task is done. No \
test framework, no network, under 40 lines. Reply with the script in one ```python block and nothing else."""
FORKED = """This change was chosen from several drafts and is in the repository now:

{diff}

{tests}
{checks}

Decide from the task text whether the change or the check is wrong. Correct the change if it is wrong or incomplete, then finish."""


def emit(type_, **fields):
    print(json.dumps({"type": type_, **fields}), flush=True)


def clip(text, limit=10000):
    """mini-swe-agent's observation rule: long output keeps its head and tail."""
    if len(text) < limit:
        return f"<output>\n{text}</output>"
    half = limit // 2
    return ("<warning>\nThe output of your last command was too long. Use head, tail, sed or a more selective search to "
            f"see less.\n</warning>\n<output_head>\n{text[:half]}\n</output_head>\n<elided_chars>\n{len(text) - limit} "
            f"characters elided\n</elided_chars>\n<output_tail>\n{text[-half:]}\n</output_tail>")


class TimeUp(Exception):
    pass


END = [None]        # when the current try has to stop, as time.time(); None for no limit


def left(most):
    """Seconds something may take: `most`, or less near the end of the try."""
    if END[0] is None:
        return most
    rest = END[0] - time.time()
    if rest <= 0:
        raise TimeUp
    return min(most, rest)


TOP = os.getcwd()


def run(command, timeout):
    """(exit code, or None when it was killed at the timeout; combined output)"""
    env = {k: v for k, v in os.environ.items() if not k.startswith("LANE_AGENT_")}
    # a scratch script outside the repository imports the code it checks, as `python3 -c` does from the top level
    env.setdefault("PYTHONPATH", ":".join(d for d in (os.path.join(TOP, "src"), TOP) if os.path.isdir(d)))
    p = subprocess.Popen(["bash", "-c", command], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         start_new_session=True, env=env | {"PAGER": "cat", "GIT_PAGER": "cat", "PYTHONDONTWRITEBYTECODE": "1"})
    try:
        out, _ = p.communicate(timeout=timeout)
        code = p.returncode
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        try:
            out, _ = p.communicate(timeout=5)
        except subprocess.TimeoutExpired as e:  # a child in another session still holds the pipe
            out = e.output or b""
        code = None
    return code, out.decode(errors="replace")


def tree():
    """A fingerprint of the working tree, lane commits included; None outside a git repository."""
    code, out = run("git rev-parse HEAD; git status --porcelain -uall; git diff HEAD; "
                    "git ls-files -o --exclude-standard -z | xargs -0 -r sha1sum", 60)
    return None if code is None else hashlib.sha1(out.encode()).hexdigest()


class Gate:
    """The caller's check, or (soft) the related tests, which count only if they passed before the work began."""

    def __init__(self, command, soft=False):
        self.command, self.seconds, self.ok, self.out, self.soft = command, 0.0, None, "", soft
        self.at = None
        if command:
            self.check(tree())
            if soft and (not self.ok or self.seconds > SLOW_GATE_S):
                self.command = ""

    def check(self, state):
        t = time.time()
        code, out = run(self.command, left(GATE_TIMEOUT))
        if code is None:
            left(1)     # stopped because the try is over, which says nothing about the code
        self.seconds, self.ok, self.at = time.time() - t, code == 0, state
        tail = "\n".join(out.strip().splitlines()[-15:])[-1500:]
        how = f"timed out after {GATE_TIMEOUT} s" if code is None else f"exited with code {code}"
        # a check that says nothing gets its own text back, so the reason can be looked for
        self.out = tail or f"(The check {how} and printed nothing. It is: {self.command})"

    def after_turn(self):
        """What to add to a tool result once files changed; "" when there is nothing new to say."""
        if not self.command or self.seconds > SLOW_GATE_S:
            return ""
        state = tree()
        if state == self.at:
            return ""
        was = self.ok
        self.check(state)
        if self.soft:
            return ("\n<tests>\nThe related tests pass.\n</tests>" if self.ok else
                    f"\n<tests>\nThe related tests fail:\n{self.out}\n</tests>")
        if self.ok:
            return "" if was else ("\n<acceptance_check>\nPASSED. If every part of the task is done, submit now.\n</acceptance_check>")
        return f"\n<acceptance_check>\nstill fails:\n{self.out}\n</acceptance_check>"


def post(body):
    for attempt in range(5):
        try:
            req = urllib.request.Request(URL, json.dumps(body).encode(), {"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=left(3600)) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors="replace")
            if e.code < 500 and e.code != 429:
                raise RuntimeError(f"the model server answered {e.code}: {text[:500]}") from None
        except OSError as e:
            left(1)
            text = repr(e)
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"the model server failed five times: {text[:500]}")


def reasoning(msg):
    return msg.get("reasoning") or msg.get("reasoning_content") or ""


def parse_thinking(s):
    """None for no cap, 0 for no thinking, as (first reply and after a failure, other replies)."""
    if s in ("on", "off"):
        return (None, None) if s == "on" else (0, 0)
    plan, _, step = s.partition(":")
    return int(plan), int(step or plan)


def ask(messages, tools, budget, used):
    """One reply: (assistant message, finish reason, usage)."""
    body = {"model": MODEL, "messages": messages, "tools": tools, "max_tokens": max(1024, min(MAX_REPLY, CONTEXT - used - 1024)),
            "chat_template_kwargs": {"enable_thinking": budget != 0, "truncate_history_thinking": False}}
    if budget:
        body["thinking_token_budget"] = budget
    r = post(body)
    c = r["choices"][0]
    return c["message"], c["finish_reason"], r.get("usage") or {}


def numbered(lines, first):
    return "\n".join(f"{i}\t{x[:400]}" for i, x in enumerate(lines, first))


def read(a):
    with open(a["file_path"], errors="replace") as f:
        lines = f.read().split("\n")
    first = max(1, int(a.get("offset") or 1))
    part = lines[first - 1:first - 1 + int(a.get("limit") or 300)]
    rest = len(lines) - (first - 1 + len(part))
    return numbered(part, first) + (f"\n({rest} more lines; the file has {len(lines)})" if rest > 0 else "")


def syntax(path, text):
    if path.endswith(".py"):
        try:
            compile(text, path, "exec", dont_inherit=True)
        except (SyntaxError, ValueError) as e:
            return f"\nThe file does not parse now: {e}"
    tool = {".go": ["gofmt", "-e", "-l"], ".js": ["node", "--check"], ".mjs": ["node", "--check"], ".cjs": ["node", "--check"]}.get(os.path.splitext(path)[1])
    if tool and os.path.isfile(path) and shutil.which(tool[0]):
        p = subprocess.run([*tool, path], capture_output=True, text=True, errors="replace", timeout=20)
        if p.returncode:
            return f"\nThe file does not parse now: {clip(p.stderr.strip(), 600)}"
    return ""


def install():
    """Fetch what the project's own tests need, so the related tests can run from the start. Failing is not fatal."""
    if os.path.exists("package.json") and not os.path.isdir("node_modules"):
        how = "ci" if os.path.exists("package-lock.json") else "install --no-package-lock"
        run(f"npm {how} --ignore-scripts --no-audit --no-fund", 150)
    if os.path.exists("pyproject.toml"):
        import tomllib
        with open("pyproject.toml", "rb") as f:
            d = tomllib.load(f)
        need = list((d.get("project") or {}).get("dependencies") or [])
        extra = [x for t in ((d.get("project") or {}).get("optional-dependencies") or {}, d.get("dependency-groups") or {})
                 for k, v in t.items() if k.startswith("test") for x in v if isinstance(x, str)]
        for want in (need, extra):
            if want:
                run("python3 -m pip install --user -q --only-binary=:all: " + " ".join(map(shlex.quote, want)), 120)


def write(a):
    path = a["file_path"]
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w") as f:
        f.write(a["content"])
    return f"Wrote {path}." + syntax(path, a["content"])


def edit(a):
    path, old, new = a["file_path"], a["old_string"], a["new_string"]
    with open(path, newline="") as f:
        text = f.read()
    n = text.count(old) if old else 0
    if n != 1 and not (n and a.get("replace_all")):
        if n:
            at = [text[:m.start()].count("\n") + 1 for m in re.finditer(re.escape(old), text)][:10]
            raise ValueError(f"old_string occurs {n} times (lines {at}). Add surrounding lines to make it unique, or set replace_all.")
        lines, want = text.split("\n"), next((x for x in old.split("\n") if x.strip()), "")
        near = difflib.get_close_matches(want, lines, 1, 0.5)
        i = lines.index(near[0]) if near else 0
        size = len(old.split("\n")) + 3
        where = f" The closest place is:\n{numbered(lines[max(0, i - 2):i + size], max(1, i - 1))}" if near else ""
        raise ValueError(f"old_string is not in {path}. It must match exactly, indentation included.{where}")
    done = text.replace(old, new) if a.get("replace_all") else text.replace(old, new, 1)
    with open(path, "w", newline="") as f:
        f.write(done)
    line = text[:text.index(old)].count("\n") + 1
    after = done.split("\n")
    a0 = max(1, line - 2)
    return f"Edited {path}. It now reads:\n{numbered(after[a0 - 1:line + len(new.split(chr(10))) + 2][:60], a0)}" + syntax(path, done)


def grep(a):
    cmd = ["grep", "-rnIE", "--exclude-dir=.git", "--exclude-dir=node_modules", "--exclude-dir=__pycache__"]
    if a.get("glob"):
        cmd.append(f"--include={a['glob']}")
    pattern = a["pattern"].replace("\\|", "|")
    p = subprocess.run([*cmd, "-e", pattern, a.get("path") or "."], capture_output=True, text=True, errors="replace", timeout=60)
    if p.returncode > 1:
        raise ValueError(p.stderr.strip()[:300])
    rows = [x.removeprefix("./").removeprefix(os.getcwd() + "/")[:300] for x in p.stdout.splitlines()]
    return "\n".join(rows[:80]) + (f"\n({len(rows) - 80} more matches)" if len(rows) > 80 else "") if rows else "No matches."


def bash(a):
    """(text for the model, failed, the submission or None)"""
    code, out = run(a["command"], left(CMD_TIMEOUT))
    first, _, rest = out.lstrip().partition("\n")
    submitted = rest.strip() if code == 0 and first.strip() == SUBMIT else None
    killed = f"<exception>The command was stopped after {CMD_TIMEOUT} s.</exception>\n" if code is None else ""
    return f"{killed}<returncode>{-1 if code is None else code}</returncode>\n{clip(out)}", code != 0, submitted


def call(name, args, allowed):
    """Run one tool call: (text for the model, failed, the submission or None)"""
    # models trained on several harnesses mix up the names of the same tool
    name = next((t for t in allowed if t.lower() == str(name).lower()), None)
    if name is None or not isinstance(args, dict):
        return f"Tool call error: call one of {', '.join(allowed)} with its arguments as an object.", True, None
    missing = [k for k in TOOLS[name]["function"]["parameters"]["required"] if not isinstance(args.get(k), str)]
    if missing:
        return f"Tool call error: {name} needs {', '.join(missing)} as text.", True, None
    if name == "Bash":
        return bash(args)
    try:
        note, key = "", "path" if name == "Grep" else "file_path"
        if args.get(key) and name != "Write" and (real := find(args[key])) != args[key]:
            note, args = f"({args[key]} does not exist. This is {real}.)\n", args | {key: real}
        text = note + {"Read": read, "Edit": edit, "Write": write, "Grep": grep}[name](args)
        return text if len(text) < 30000 else clip(text, 30000), False, None
    except (OSError, ValueError, subprocess.TimeoutExpired) as e:
        return f"{name} failed: {e}", True, None


def calls_of(msg):
    out = []
    for c in msg.get("tool_calls") or []:
        f = c.get("function") or {}
        try:
            args = json.loads(f.get("arguments") or "{}")
        except ValueError:
            args = None
        for k in ("file_path", "path"):     # $HOME/check.py is a path in the shell, so the model expects it here too
            if isinstance(args, dict) and isinstance(args.get(k), str):
                args[k] = os.path.expanduser(os.path.expandvars(args[k]))
        out.append((c.get("id"), f.get("name"), args))
    return out


def already_read(reads):
    """The starting context as a turn of the model's own: its calls, and what they returned."""
    calls, results = [], []
    for i, (name, args) in enumerate(reads):
        path = os.path.abspath(args["file_path" if name == "Read" else "path"])
        args = args | {"file_path" if name == "Read" else "path": path}
        body, bad, _ = call(name, args, [name])
        if not bad and body != "No matches.":
            calls.append({"id": f"start{i}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}})
            results.append({"role": "tool", "tool_call_id": f"start{i}", "content": body})
    return [{"role": "assistant", "content": "I'll read the code the task names and see which tests cover it.", "tool_calls": calls}, *results] if calls else []


def find(path):
    """The path itself, or the one tracked file it must mean: a wrong directory or a misspelled one is common."""
    if os.path.exists(path):
        return path
    names = subprocess.run(["git", "ls-files"], capture_output=True, text=True).stdout.split("\n")
    parts = path.strip("/").split("/")
    for n in range(len(parts), 0, -1):
        hits = [f for f in names if f == "/".join(parts[-n:]) or f.endswith("/" + "/".join(parts[-n:]))]
        if hits:
            return hits[0] if len(hits) == 1 else path
    return path


def in_repo(path):
    return isinstance(path, str) and os.path.abspath(find(path)).startswith(os.getcwd() + os.sep)


def untracked():
    return set(run("git ls-files -o --exclude-standard", 60)[1].split("\n")) - {""}


def snapshot(paths):
    out = {}
    for p in paths:
        try:
            with open(p, "rb") as f:
                out[p] = f.read()
        except OSError:
            out[p] = None
    return out


def restore(files):
    for p, data in files.items():
        if data is None:
            if os.path.exists(p):
                os.remove(p)
        else:
            os.makedirs(os.path.dirname(p) or ".", exist_ok=True)
            with open(p, "wb") as f:
                f.write(data)


def kept(msg):
    """A reply as it goes back into the history: the fields the chat template reads, the thinking included, as NVIDIA serves it."""
    keep = {"role": "assistant", "content": msg.get("content") or ""}
    if reasoning(msg):  # vLLM reads the first name, the model's template the second
        keep["reasoning"] = keep["reasoning_content"] = reasoning(msg)
    if msg.get("tool_calls"):
        keep["tool_calls"] = msg["tool_calls"]
    return keep


TREE = threading.Lock()


def draft(history, msg, reply):
    """One whole change, as {path: bytes}, or None. The model edits over several replies, starting from `msg` when it is given.

    Drafts are written at the same time but share one tree, so each keeps its files apart: they are put in the tree for its own
    calls, under a lock, and taken out again. `reply(history, first)` returns the next message, or None to stop.
    """
    files, history = {}, list(history)
    for n in range(DRAFT_REPLIES):
        msg = msg or reply(history, n == 0)
        calls = calls_of(msg) if msg else []
        if not calls:
            break
        history.append(kept(msg))
        with TREE:
            paths = set(files) | {g["file_path"] if name == "Write" else find(g["file_path"]) for _, name, g in calls
                                  if name in ("Edit", "Write") and isinstance(g, dict) and isinstance(g.get("file_path"), str)}
            before = snapshot(paths)
            restore(files)
            try:
                for i, name, g in calls:
                    body = call(name, g, ["Read", "Grep", "Edit", "Write"])[0]
                    history.append({"role": "tool", "tool_call_id": i, "content": body})
                files = snapshot(paths)
            finally:
                restore(before)
        msg = None
    with TREE:
        same = files == snapshot(files)
    broken = any(p.endswith(".py") and syntax(p, d.decode(errors="replace")) for p, d in files.items() if d is not None)
    return None if broken or same else files


def script_of(msg):
    """The check script in a reply: a fenced block, or, since the model likes its tools, a file it writes or Python it runs."""
    found = re.findall(r"```(?:python|py)?\n(.*?)```", msg.get("content") or "", re.S)
    for _, name, g in calls_of(msg):
        if name == "Write" and isinstance(g, dict):
            found.append(str(g.get("content", "")))
        elif name == "Bash" and isinstance(g, dict):
            found += [m[1] for m in re.findall(r"<<-?\s*['\"]?(\w+)['\"]?[^\n]*\n(.*?)\n\1", str(g.get("command", "")), re.S)]
    found = [f for f in found if "assert" in f and not syntax("check.py", f)]
    return found[-1] if found else None


def fork(messages, tools, patches, checks, budget, used, gate, first=None, step=None):
    """Ask for complete changes and check scripts at once, run each change against each check, and leave the best one in the tree.

    A check counts if it fails on the code as it was. Changes that pass the same checks form a group; the group with the most
    replies times checks wins, as in CodeT (arXiv 2207.10397), because independent wrong answers rarely agree. Returns (settled,
    message for the model, log): settled when the related tests pass and the change passes most of the checks that count.
    """
    spent = []

    def reply(history, opening=True):
        try:
            msg, _, usage = ask(history, tools, budget if opening or step is None else step, used)
        except RuntimeError:
            return None
        spent.append(usage.get("completion_tokens", 0))
        return msg

    def sample(i):
        if i == 0 and first:                # the reply that wanted to edit is the first draft
            return draft(messages, first, reply)
        if i < patches:
            return draft([*messages, {"role": "user", "content": ASK_CHANGE}], None, reply)
        history = [*messages, {"role": "user", "content": ASK_CHECK}]
        for n in range(CHECK_REPLIES):
            msg = reply(history, n == 0)
            if not msg or script_of(msg) or n == CHECK_REPLIES - 1:
                return msg
            # the model often opens one more file, or starts on the change, before it writes the script
            history.append(kept(msg))
            for i, name, g in calls_of(msg):
                with TREE:
                    body = call(name, g, ["Read", "Grep"])[0] if name in ("Read", "Grep") else "Not run. Only Read and Grep work here."
                history.append({"role": "tool", "tool_call_id": i, "content": body})
            history.append({"role": "user", "content": ASK_SCRIPT})

    t = time.time()
    with ThreadPoolExecutor(patches + checks) as pool:
        got = list(pool.map(sample, range(patches + checks)))
    log = {"patches": patches, "checks": checks, "ask_s": round(time.time() - t, 1), "tokens": sum(spent)}
    drafts, votes = {}, Counter()
    for files in got[:patches]:
        if files:
            key = tuple(sorted(files.items(), key=lambda x: x[0]))
            drafts[key] = files
            votes[key] += 1
    scripts = [found for g in got[patches:] if g and (found := script_of(g))]
    log["check_replies"] = [{"text": (g.get("content") or "")[:1500], "calls": [[n, str(c)[:1500]] for _, n, c in calls_of(g)]} if g else None for g in got[patches:]]
    box, names, others = tempfile.mkdtemp(), [], untracked()
    for i, text in enumerate(scripts):
        names.append(os.path.join(box, f"check{i}.py"))
        with open(names[-1], "w") as f:
            f.write(text)

    def passes(name):
        code, out = run(f"PYTHONPATH=.:$PYTHONPATH timeout 20 python3 {name}", 25)
        return code == 0, "\n".join(out.strip().splitlines()[-4:])[-500:]

    with ThreadPoolExecutor(8) as pool:
        at_start = dict(zip(names, pool.map(passes, names)))
        log["scripts"], log["at_start"] = len(names), [[ok, out[-200:]] for ok, out in at_start.values()]
        names = [n for n in names if not at_start[n][0]]
        rows = []
        for key, files in drafts.items():
            before = snapshot(files)
            restore(files)
            tests = True
            if gate.command:
                gate.check(None)
                tests = gate.ok
            res = dict(zip(names, pool.map(passes, names)))
            rows.append({"files": files, "votes": votes[key], "tests": tests, "out": gate.out, "res": res,
                         "good": frozenset(n for n in names if res[n][0]), "size": sum(len(d or b"") for d in files.values())})
            restore(before)
    log |= {"distinct": len(rows), "checks_that_count": len(names), "seconds": round(time.time() - t, 1),
            "rows": [[w["votes"], w["tests"], len(w["good"])] for w in rows]}
    if not rows:
        return False, "", log
    group = Counter()
    for w in rows:
        group[(w["tests"], w["good"])] += w["votes"]
    for extra in untracked() - others:      # a check script may leave files behind
        os.remove(extra)
    best = max(rows, key=lambda w: (w["tests"], group[(w["tests"], w["good"])] * len(w["good"]), group[(w["tests"], w["good"])], w["votes"], -w["size"]))
    restore(best["files"])
    agree = group[(best["tests"], best["good"])]
    decided = bool(gate.command) and not gate.soft      # the caller's own check needs no vote
    settled = best["tests"] and (decided or (agree >= 2 and len(names) > 0 and 2 * len(best["good"]) > len(names)))
    log |= {"agree": agree, "passed": len(best["good"]), "settled": settled}
    if gate.command:
        gate.ok, gate.out, gate.at = best["tests"], best["out"], tree()
    failed = [n for n in names if n not in best["good"]][:2]
    shown = []
    for n in failed:
        with open(n) as f:
            shown.append(f"This check, written from the task text by another reply, fails on it:\n```python\n{f.read().strip()}\n```\n{best['res'][n][1]}")
    say = FORKED.replace("{diff}", clip(change(), 8000)).replace(
        "{tests}", "" if not gate.command else "The related tests pass." if best["tests"] else f"The tests fail on it:\n{best['out']}").replace(
        "{checks}", "\n\n".join(shown) or "No check written from the task text fails on it.")
    return settled, say, log


def change():
    """The work so far as a diff, new files included."""
    run("git add -AN", 60)
    return run("git diff HEAD", 60)[1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--thinking", default="on")
    ap.add_argument("--tools", choices=TOOL_SETS, default="all")
    ap.add_argument("--task", default="", help="collect starting context for this task and add it to the prompt")
    ap.add_argument("--review", action="store_true", help="have the model compare its change with the task once")
    ap.add_argument("--fork", default="", help="PATCHES:CHECKS, how many changes and check scripts to ask for at the first edit")
    ap.add_argument("--time", type=float, default=0, help="seconds this run may take, with a second try if the first one fails")
    ap.add_argument("prompt")
    a = ap.parse_args()
    plan, step = parse_thinking(a.thinking)
    allowed = TOOL_SETS[a.tools].split()
    tools = [TOOLS[t] for t in allowed]
    top, reads, related = "", [], ""
    if a.task:
        try:
            install()
        except Exception as e:
            print(f"dependencies not installed: {e!r}", file=sys.stderr)
        try:
            top, reads, related = context_pack.collect(a.task)
        except Exception as e:  # the lane can still find its own way
            print(f"no starting context: {e!r}", file=sys.stderr)
    check = os.environ.get("PI_LANES_GATE", "")
    gate = Gate(check or (related if a.tools == "all" else ""), soft=not check)
    start = tree()
    if not (a.time and a.task and a.tools == "all"):
        return finish(*work(a, tools, allowed, plan, step, top, reads, gate, start))
    # two tries, each kept as (ended by itself, how good, what it said, its files)
    original, over, tries, note = save(), T0 + a.time, [], ""
    for share in (FIRST_TRY, 1):
        if tries:
            go_back(original)
            gate.ok, gate.at = gate_at_start
        gate_at_start = gate.ok, gate.at
        END[0] = time.time() + (over - time.time()) * share
        best = Best(gate, original)
        try:
            said = work(a, tools, allowed, plan, step, top, reads, gate, start, note, best)
        except TimeUp:
            said = SAID[0], "out of time", "fail"
        END[0] = None
        if not said[1] and tree() != start and not source_changed():
            said = said[0], "only scratch or test files were changed", "fail"
        best.settle(keep=not said[1])
        tries.append((not said[1], best.rank, said, best.files))
        emit("try", ended=not said[1], rank=best.rank, problem=said[1], at=round(time.time() - T0, 1))
        if not said[1] or over - time.time() < SECOND_TRY_S:
            break
        note = AGAIN.replace("{why}", said[1] + ("" if best.rank else ", and no source file had changed"))
    chosen = max(tries, key=lambda t: (t[0] and t[1] > 0, t[1], t[0]))
    if chosen is not tries[-1]:
        go_back(chosen[3])
    return finish(*chosen[2])


SAID = [""]     # the last text of the current try, for when the time runs out in the middle of a step


def source_changed():
    """Whether a source file differs from the start, leaving out tests and scratch files."""
    tracked = run("git diff --name-only HEAD", 60)[1].split("\n")
    new = [f for f in untracked() if not re.search(r"scratch|check|repro|verify|debug|tmp|(^|/)zz", f, re.IGNORECASE)]
    return any(f.endswith(context_pack.CODE_EXT) and not context_pack.is_test(f) for f in tracked + new)


def save():
    """The working tree, new files included, as a git tree; ignored files are left out."""
    index = os.path.join(tempfile.gettempdir(), f"lane-index-{os.getpid()}")
    code, out = run(f"export GIT_INDEX_FILE={shlex.quote(index)}; rm -f $GIT_INDEX_FILE; git read-tree HEAD && git add -A && git write-tree", 60)
    if code:
        raise RuntimeError(f"cannot save the working tree: {out[-300:]}")
    return out.split()[-1]


def go_back(files):
    code, out = run(f"git add -A && git read-tree --reset -u {files} && git reset -q", 60)
    if code:
        raise RuntimeError(f"cannot restore the working tree: {out[-300:]}")


def builds(known={}):
    """(whether the changed code builds, else what is wrong with it). A build that also fails on the original code says nothing."""
    names = [f for f in run("git diff --name-only HEAD", 60)[1].split("\n") + sorted(untracked()) if f.endswith(context_pack.CODE_EXT) and os.path.isfile(f)]
    commands = set()
    for f in names:
        if f.endswith(".go"):
            commands.add(f"go test -run '^$' ./{os.path.dirname(f)}")
        elif f.endswith(".rs"):
            up = os.path.dirname(f)
            while up and not os.path.exists(f"{up}/Cargo.toml"):
                up = os.path.dirname(up)
            commands.add(f"cd ./{up} && cargo check -q --tests")
        else:
            with open(f, errors="replace") as h:
                if wrong := syntax(f, h.read()).strip():
                    return False, f"{f}: {wrong}"
    for c in sorted(commands):
        code, out = run(c, left(180))
        if code is None:
            left(1)
        if code:
            if c not in known:
                now = save()
                go_back(run("git rev-parse HEAD^{tree}", 60)[1].strip())
                known[c] = run(c, left(180))[0] == 0
                go_back(now)
            if known[c]:
                return False, out.strip()[-1500:]
    return True, ""


class Best:
    """The best version of a try: 0 no source change, 1 does not build, 2 builds, 3 builds and the related tests pass."""
    def __init__(self, gate, original):
        self.gate, self.rank, self.files = gate, 0, original

    def look(self, state):
        if not source_changed():
            return
        rank = 1
        if builds()[0]:
            g = self.gate
            rank = 2 if g.command and not (g.ok and g.at == state) else 3
        if rank >= self.rank:
            self.rank, self.files = rank, save()

    def settle(self, keep):
        """End on the best version; a try that ended by itself keeps what it has."""
        if keep:
            self.rank, self.files = 0, save()
            self.look(tree())
        else:
            go_back(self.files)


def work(a, tools, allowed, plan, step, top, reads, gate, start, note="", best=None):
    """One conversation, to its end: (what it said last, what went wrong or "", the result)."""
    where = f"The repository is at {os.getcwd()}" + (f". Top level: {top}" if top else "")
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": a.prompt.replace("{where}", where) + note}]
    messages += already_read(reads) if a.tools == "all" else []
    misses, used, refused, last, reviewed = 0, 0, None, "", not a.review
    repeated, times, hard = None, 0, True
    seen, checks, idle, unbuilt = start, 0, 0, False
    patches, scripts = (int(x) for x in a.fork.split(":")) if a.fork else (0, 0)

    for _ in range(MAX_STEPS):
        t = time.time()
        msg, stop, usage = ask(messages, tools, plan if hard else step, used)
        used = usage.get("total_tokens", used)
        calls, text = calls_of(msg), msg.get("content") or ""
        last = SAID[0] = text.strip() or last
        cached = (usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
        emit("message_end", message={
            "role": "assistant", "stopReason": {"length": "length", "stop": "stop"}.get(stop, "toolUse"),
            "durationMs": round(1000 * (time.time() - t)), "at": round(t - T0, 1),
            "usage": {"input": usage.get("prompt_tokens", 0) - cached, "cacheRead": cached, "output": usage.get("completion_tokens", 0)},
            "content": [{"type": "thinking", "thinking": reasoning(msg)}, {"type": "text", "text": text}]
            + [{"type": "toolCall", "id": i, "name": n, "arguments": g} for i, n, g in calls]})
        if patches and any(n in ("Edit", "Write") and isinstance(g, dict) and in_repo(g.get("file_path")) for _, n, g in calls):
            # the reply that wanted to edit is one draft's worth of opinion; ask for several, whole ones, from the same point
            settled, say, log = fork(messages, tools, patches, scripts, plan, used, gate, msg, step)
            patches = 0
            emit("fork", **log)
            emit("message_end", message={"role": "assistant", "stopReason": "stop", "content": [], "usage": {"input": 0, "cacheRead": 0, "output": log["tokens"]}})
            if settled:
                return ("Changed " + ", ".join(run("git diff --name-only HEAD", 60)[1].split()) + ": the draft most replies and checks agreed on.",
                        "", "pass" if not gate.soft and gate.command else "none")
            if say:
                messages.append({"role": "user", "content": say})
                hard, seen, checks = True, tree(), 0      # exploring does not count as checking
                continue
        messages.append(kept(msg))
        results, submitted, hard = [], None, False
        for i, name, args in calls:
            body, bad, done = call(name, args, allowed)
            submitted = done if done is not None else submitted
            times = times + 1 if (name, args, body) == repeated else 1
            repeated = (name, args, body)
            if times >= REPEAT_WARN:
                body += (f"\n<warning>You have made this exact call {times} times in a row with the same result. Making it again "
                         f"will not help. Do something different; the repository is at {os.getcwd()}.</warning>")
            hard = hard or bad
            emit("tool_execution_end", toolCallId=i, toolName=name, isError=bad, result={"content": [{"type": "text", "text": body}]})
            results.append({"role": "tool", "tool_call_id": i, "content": body})
        emit("turn_end")
        nudge = []
        say = None      # what to answer a reply that made no call, or a submission that is not accepted
        if not calls:
            if a.tools != "all" or misses or (source_changed() if a.task else tree() != start):
                submitted = text.strip()
            else:
                misses, say = misses + 1, NOTHING_DONE
        if submitted is None:
            if results:
                extra = gate.after_turn()
                hard = hard or "fail" in extra[:40]
                results[-1]["content"] += extra
                state = tree()
                checks = 0 if state != seen else checks + 1
                if state != seen and best:
                    best.look(state)
                seen = state
                idle = 0 if a.tools != "all" or not a.task or source_changed() else idle + 1
                if idle >= EDIT_SAY and (idle - EDIT_SAY) % EDIT_AGAIN == 0:
                    hard = True
                    nudge = [{"role": "user", "content": EDIT_NOW.replace("{n}", str(idle))}]
                # a build may rewrite a list of authors or a lock file: only changed code is work that can be finished
                if a.tools == "all" and state != start and (gate.ok or not gate.command) and code_changed():
                    if checks >= CHECKS_STOP:
                        return last, "", "pass" if gate.command and not gate.soft else "none"
                    if checks >= CHECKS_WARN:
                        hard = False
                        results[-1]["content"] += (f"\n<warning>{checks} steps since your last change to the repository. Either change the repository "
                                                   "now because a result was wrong, or finish: one sentence, no tool call.</warning>")
                    elif checks >= CHECKS_SAY:
                        results[-1]["content"] += "\n(If the task's examples came out right, finish now: one sentence, no tool call.)"
            if times >= REPEAT_STOP:
                return last, f"the same call was repeated {times} times", "fail"
        elif gate.command:
            state = tree()
            if state != gate.at or not gate.ok:
                gate.check(state)
            if not gate.ok:
                if refused == (state, gate.out):
                    return submitted or last, "the check fails the same way after two submissions", "fail"
                refused, hard, submitted = (state, gate.out), True, None
                what = "the related tests, which passed before your change, fail" if gate.soft else "the acceptance check fails"
                say = f"Not accepted: {what}. Fix the cause in the code, then finish again.\n{gate.out}"
        if submitted is not None and best and not unbuilt and tree() != start and (broken := builds()[1]):
            unbuilt, hard, submitted = True, True, None
            say = f"Not accepted: the code does not build. Fix that, then finish again.\n{broken}"
        if submitted is not None and not reviewed and tree() != start:
            reviewed, hard, submitted = True, True, None
            say = REVIEW.replace("{diff}", clip(change(), 12000))
        if submitted is not None:
            return submitted or last, "", "pass" if gate.command and not gate.soft else "none"
        if say and results:
            results[-1]["content"] = say
        messages += (results or [{"role": "user", "content": say}]) + nudge
        if used > CONTEXT - 12000:
            return last, "the conversation filled the context window", "fail"
    return last, f"{MAX_STEPS} steps used", "fail"


def code_changed():
    names = run("git diff --name-only HEAD", 60)[1].split("\n") + sorted(untracked())
    return any(f.endswith(context_pack.CODE_EXT) for f in names)


def finish(summary, problem, result="fail"):
    """The last event carries the RESULT line lanes.parse_result reads."""
    line = " ".join(f"{problem + ': ' if problem else ''}{summary}".split())[:280]
    # a report, or a test lane's summary, gives its own verdict
    own = not problem and result == "none" and re.search(r"RESULT:\s*(pass|fail|none)\b", summary, re.IGNORECASE)
    text = summary if own else f"{summary}\nRESULT: {result} - {line}"
    emit("message_end", message={"role": "assistant", "stopReason": "stop", "usage": {}, "content": [{"type": "text", "text": text}]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
