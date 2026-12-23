"""pi-lanes: an MCP server that runs coding agents (lane_agent.py; pi for team lanes) against Cascade-3 on one GPU,
taking its inputs and returning its outputs as git references.

Two parts. `front` is a small CPU function that serves the MCP endpoint and the bundle route and
keeps job state in the Modal Dict `pi-lanes-jobs`, so connecting and listing tools never start
the GPU. `Lanes` is the GPU worker (one L40S): vLLM serving Nemotron-Labs Cascade-3-30B-A3B
(bench.py measured the same setup) plus the lanes, each one agent run in a fresh clone, all
batched by vLLM. start_tasks spawns work on it; warm() starts it ahead of time.

The interface keeps the calling model's output tokens small: nothing the caller would otherwise
type passes through a tool argument.
  in   repo + ref (a branch or SHA the caller pushed, e.g. `git push origin HEAD:wip/x`)
  out  each lane commits to a thin git bundle, served at GET /bundle/<job_id>; the row for
       the lane carries a ready `fetch` command that downloads it and creates branch
       lanes/<job_id> in the caller's clone, plus the SHA, a diffstat and a summary.
The server never pushes, so it holds no credential that can write to GitHub. An optional
read-only GITHUB_TOKEN (Modal secret `pi-lanes-github`) lets it clone private repositories.
Diffs come back inline only on request, or when no bundle could be made.

MCP tools:
  start_tasks(repo, tasks, ref="", attempts=1, check="", role="implement", target="")
                                  -> job ids, one call for many lanes
  wait_all(job_ids, wait_s=50)   -> one compact row per finished job, plus the ids still running
  get_task(job_id, include_diff=False)   -> the row plus stderr, the last tool error, the final message
  list_tasks()
  warm(hours=0)                   start the GPU now; hours > 0 keeps it warm that long
  sandbox_repo()                  a bare repository with a failing test, for trials

Roles (ROLES below; templates are written to /opt/pi-agent/roles/<role>.md): implement (the
default) edits anything; test may only leave changes under test paths (the harness reverts the
rest); review, security and ideate get read-only tools and return a report instead of a commit.
`target` (a lane job id, or a git ref) is checked out for the lane to read.

ship_task runs test, implement, review and fix lanes for one task (see ship()). A check, or the
pipeline's tests, gates an implement lane: pi_ext/lane_ext.js runs it before the lane may stop.
The lanes of a team share a mailbox and notes. The image has Playwright and Chromium, so a gate
can load a page.

Failure feedback: each row carries the exit code, the stop reason of the last model reply
(`length` means a reply hit maxTokens), tool-call and tool-error counts, and the last 20 lines of
the check. Every lane's pi JSONL event stream, plus a closing `pi_lanes_harness` record with the
full stderr and check output, is served at GET /log/<job_id>; the row's `log` command fetches it.

Auth: `Authorization: Bearer <token>` or `?key=<token>` (Modal secret `pi-lanes-auth`), for the
MCP endpoint and the bundle and log routes alike. each pi runs as its own unprivileged user, whose
environment holds no token; git runs in root-owned processes that get the read token through
environment variables, never on a command line.

Deploy, from this directory, through claude-workspace's relay:
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- deploy lanes.py
"""
import json
import os
import re
import shlex
import time
import uuid
from pathlib import Path

import modal

MP = "/weights/cascade3"
app = modal.App("pi-lanes")
weights = modal.Volume.from_name("cascade3-weights")
bundle_vol = modal.Volume.from_name("pi-lanes-bundles", create_if_missing=True)
jobs_dict = modal.Dict.from_name("pi-lanes-jobs", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "curl", "ca-certificates")
    .run_commands(
        "curl -fsSL https://deb.nodesource.com/setup_22.x | bash -",
        "apt-get install -y nodejs",
        "npm install -g --ignore-scripts @earendil-works/pi-coding-agent",
        # a headless browser for gates that load the page: lanes cannot apt-get or download one
        "npm install -g playwright",
        "PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers playwright install --with-deps chromium",
        "useradd --create-home --shell /bin/bash lane",
        # Go and Rust, linked where every lane's PATH finds them
        "apt-get install -y build-essential && curl -fsSL https://go.dev/dl/go1.25.0.linux-amd64.tar.gz | tar -C /usr/local -xz",
        "curl -fsSL https://static.rust-lang.org/dist/rust-1.97.0-x86_64-unknown-linux-gnu.tar.xz | tar -xJ -C /tmp"
        " && /tmp/rust-1.97.0-x86_64-unknown-linux-gnu/install.sh --prefix=/usr/local --without=rust-docs && rm -rf /tmp/rust-1.97.0*",
        "ln -s /usr/local/go/bin/go /usr/local/go/bin/gofmt /usr/local/bin/",
        "git config --system --add safe.directory '*'",
    )
    .pip_install("vllm>=0.34", "mcp>=2.2,<3", "aiohttp", "pytest")
    # one user per lane (LANE_USERS); "lanes" is the group a team's lanes share a mailbox through
    .run_commands("groupadd lanes",
                  "for i in $(seq 0 63); do useradd --no-create-home --groups lanes lane$i; done")
    .env({"VLLM_USE_DEEP_GEMM": "0"})
    .add_local_dir(Path(__file__).resolve().parent / "pi_ext", "/opt/pi-ext")
    .add_local_file(Path(__file__).resolve().parent / "lane_agent.py", "/opt/lane-agent/lane_agent.py")
    .add_local_file(Path(__file__).resolve().parent / "context_pack.py", "/opt/lane-agent/context_pack.py")
)
front_image = modal.Image.debian_slim(python_version="3.12").apt_install("git").pip_install("mcp>=2.2,<3")

PI_DIR = "/opt/pi-agent"
EXCLUDES = "/opt/lane-excludes"
BUNDLES = "/bundles"
BARE = f"{BUNDLES}/sandbox"
LOGS = f"{BUNDLES}/logs"
URL = "https://oaustegard--pi-lanes-front.us-east.modal.run"
INLINE_DIFF = 20_000
MAX_LOG = 32 * 1024 * 1024
JOB_ID = r"[0-9a-f]{12}"
# One reply (thinking included) may use MAX_OUT tokens. pi starts compacting when free context
# falls below reserveTokens, so the reserve must exceed MAX_OUT or a long conversation sends a
# request whose input plus max_tokens is over the 131072-token window, which vLLM rejects.
MAX_OUT = 32768
# Lanes that run their agent at once on the one GPU; the rest wait as "queued". The int4 weights leave a cache of about
# 3.2M tokens, 24 lanes at the full 131,072-token context. On the same 21 bugs 16 lanes finished sooner than 8 with as many
# fixed (RESULTS.md, 2026-12-23); more than 16 has not been measured with the agent.
# A lane's timeout starts when it gets a slot, so waiting does not use it up.
MAX_LANES = 16
# One Unix user per running lane, so it can neither read nor write another's clone: two lanes sharing a
# user overwrote and committed each other's files (2026-12-22). More users than lanes, because a lane
# keeps its user while its check runs, after it has given up its slot.
LANE_USERS = tuple(f"lane{i}" for i in range(4 * MAX_LANES))
# Seconds a lane's agent may run. In benchmark round 3 (8 lanes, about 42 generated tokens per second
# each) lanes wrote 28K to 98K tokens per task, and 6 of the 9 passing lanes were still working when
# their 1,500-2,400 s timeout killed them; the old 1,200 s default would have cut most of them off.
LANE_TIMEOUT_S = 3600
# ship_task's test lane gets less: left to run, it implemented the whole feature for 40 minutes.
TEST_TIMEOUT_S = 1200
# Thinking per reply is capped by vLLM's thinking_token_budget (pi sends the budget of the
# thinking level; vLLM forces </think> when it is spent). Without the cap Cascade-3 planned whole
# solutions in thinking until a reply hit MAX_OUT with no tool call, which ended pi's run. When
# the budget runs out vLLM appends THINK_END; a bare </think> made the model end its reply at once
# with no text and no call, so the string carries a turn toward acting.
THINK_END = "\n\nI have thought enough. Now I will act on this plan with my next tool call.\n</think>"
THINK_BUDGET = 4096
SETTINGS_JSON = ('{"compaction": {"reserveTokens": 40960}, "thinkingBudgets": '
                 f'{{"minimal": 1024, "low": 2048, "medium": {THINK_BUDGET}, "high": 16384}}}}\n')
EXT_DIR = "/opt/pi-ext"
TEAMS = "/tmp/teams"
TEAM_TOOLS = "mail_send,remember"
# What a lane needs to require("playwright") and launch the image's Chromium.
BROWSER_ENV = {"NODE_PATH": "/usr/lib/node_modules", "PLAYWRIGHT_BROWSERS_PATH": "/opt/pw-browsers"}
MODELS_JSON = """{
  "providers": {
    "lane": {
      "baseUrl": "http://127.0.0.1:8000/v1",
      "api": "openai-completions",
      "apiKey": "none",
      "models": [{
        "id": "nemotron-cascade-3",
        "reasoning": true,
        "contextWindow": 131072,
        "maxTokens": 32768,
        "compat": {
          "thinkingFormat": "chat-template",
          "chatTemplateKwargs": {"enable_thinking": "$thinking.enabled"},
          "maxTokensField": "max_tokens",
          "thinkingTokenBudgetField": "thinking_token_budget",
          "supportsDeveloperRole": false
        }
      }]
    }
  }
}
"""
PARTS_RULE = f"""- Write a file longer than about 200 lines in parts: create it with the first part, then
  append the rest with bash (`cat >> FILE <<'EOF'`) or edit calls. One reply, thinking included,
  is cut off at {MAX_OUT} tokens, and a tool call cut off that way is lost.
- Keep your thinking short and act: read what you need, then write code and run it. Plans made
  only in thinking are lost when a reply is cut off.
- Put scratch files and downloads under /tmp, not in the repository: the harness commits every
  file left in the working tree."""
READ_ONLY_RULE = """- You can read files and run commands, but do not change, create or delete any file, with
  bash or otherwise; anything you leave in the working tree is discarded."""
WRITE_TOOLS = "read,bash,edit,write,grep,find,ls"
READ_TOOLS = "read,grep,find,ls,bash"
# Each role is a prompt template ({task} and {context} are filled in per lane), a pi --tools
# allowlist, and what the harness keeps of the working tree: "all", "tests" (changes outside test
# paths are reverted) or "none" (a report only). The worker writes each template to
# {PI_DIR}/roles/<role>.md, root-owned, for reading on the box; prompts are built from this dict.
ROLES = {
    "implement": {"tools": WRITE_TOOLS, "writes": "all", "template": f"""\
You are working in a git repository in the current directory.
{{context}}
Task: {{task}}

Rules:
- Make the smallest change that does the task. Do not touch unrelated files.
- If the repository has tests related to your change, run them; install a missing test
  dependency with pip if you need one. If the task names a test, make it pass.
- Do not commit; the harness commits your working tree when you finish.
{PARTS_RULE}
- End your final message with one line of exactly this form:
  RESULT: <pass|fail|none> - <one sentence on what you changed and how you checked it>
  where pass means the relevant tests ran and passed, fail means they ran and failed,
  and none means there were no tests to run.
"""},
    "test": {"tools": WRITE_TOOLS, "writes": "tests", "template": f"""\
You are writing tests in a git repository in the current directory.
{{context}}
Task: {{task}}

Rules:
- Write or change test files only: files under a tests/, test/, __tests__/ or spec/ directory,
  or named like test_*.py, *_test.py, *_test.go, *.test.js, *.spec.ts or conftest.py. Do not
  change the code under test; the harness reverts every change outside test paths.
- Follow the repository's existing test layout and framework. Run the tests you wrote; install a
  missing test dependency with pip if you need one.
- Do not implement the task, not even to try your tests out: source changes are thrown away.
  Stop once the tests are written and fail because the feature is missing.
- Put new tests in new files. A new test must run on its own, with no server or other setup.
- Each new test file is run from the repository root, as `node --test <path>` or
  `python -m pytest <path>`. Run yours exactly that way, and find files relative to the test
  file, not the current directory.
- The task text overrides any spec file it points to. Never test for a change the task says not
  to make: the implementers cannot pass it.
- A test that fails because the code is wrong is a finding, not something to fix: keep it,
  and say which test fails and why.
- Do not commit; the harness commits your working tree when you finish.
{PARTS_RULE}
- End your final message with one line of exactly this form:
  RESULT: <pass|fail|none> - <one sentence on what the tests cover and how they ran>
  where pass means the new tests ran and passed, fail means at least one ran and failed,
  and none means they could not be run.
"""},
    "review": {"tools": READ_TOOLS, "writes": "none", "template": f"""\
You are reviewing code in a git repository in the current directory.
{{context}}
Task: {{task}}

Rules:
{READ_ONLY_RULE}
- Read the change and the code around it; run the tests if that helps you judge it.
- Report only real problems, most severe first. For each: the file and line, what is wrong, and
  a concrete case where it fails (this input or state gives this wrong result). Leave out style
  and taste unless the task asks for them.
- Say what must change, not a rewrite.
- End your final message with one line of exactly this form:
  RESULT: <pass|fail|none> - <one sentence verdict>
  where pass means no blocking problem, fail means at least one blocking problem, and none
  means there was nothing to review.
"""},
    "security": {"tools": READ_TOOLS, "writes": "none", "template": f"""\
You are auditing the security of code in a git repository in the current directory.
{{context}}
Task: {{task}}

Rules:
{READ_ONLY_RULE}
- Look for ways an attacker or a careless caller could cause harm: injection (shell, SQL, path,
  template), secrets in code or logs, missing authentication or authorization checks, unsafe
  deserialization, unbounded resource use, and trust in input that should be checked.
- Report only issues you can tie to code, most severe first. For each: severity
  (critical/high/medium/low), the file and line, and how it would be exploited, step by step.
- End your final message with one line of exactly this form:
  RESULT: <pass|fail|none> - <one sentence verdict>
  where pass means no issue of medium severity or worse, fail means at least one, and none
  means there was nothing to audit.
"""},
    "ideate": {"tools": READ_TOOLS, "writes": "none", "template": f"""\
You are proposing ideas for a git repository in the current directory.
{{context}}
Task: {{task}}

Rules:
{READ_ONLY_RULE}
- Read enough of the code to ground each idea in it.
- Propose three to seven distinct ideas, best first. For each: what it is, the files it would
  touch, a rough size (small, medium, large), and the main risk.
- End your final message with one line of exactly this form:
  RESULT: none - <one sentence naming the idea you would do first>
"""},
}
# Paths the test role may change.
TEST_PATH = re.compile(
    r"(^|/)(tests?|__tests__|specs?|testdata|fixtures)/"
    r"|(^|/)(test_[^/]*|[^/]*_test\.[^/]+|[^/]*\.(test|spec)\.[^/]+|conftest\.py|[^/]*Tests?\.(java|kt|cs|swift))$")


def is_test_path(path):
    return bool(TEST_PATH.search(path))


AGENT = "/opt/lane-agent/lane_agent.py"
# lane_agent.py's first message: the wording of mini-swe-agent 2.1.0's benchmark config (MIT), the harness
# NVIDIA measured this model with, with the role's own rules and a submit step that needs no patch file.
AGENT_PROMPT = """\
<pr_description>
Consider the following PR description:
{task}
</pr_description>
{context}
<instructions>
# Task Instructions

## Overview

You're a software engineer interacting continuously with a computer by submitting commands.
{overview}
<IMPORTANT>This is an interactive process where you will think and issue AT LEAST ONE command, see the result, then think and issue your next command(s).</important>

For each response:

1. Include a THOUGHT section explaining your reasoning and what you're trying to accomplish
2. Provide one or more bash tool calls to execute

## Important Boundaries

{rules}

## Recommended Workflow

{workflow}

## Command Execution Rules

- Your response MUST include AT LEAST ONE bash tool call. You can make MULTIPLE tool calls in a single response when the commands are independent (e.g., searching multiple files, reading different parts of the codebase).
- Directory or environment variable changes are not persistent. Every action is executed in a new subshell, in the repository root.
- Always use non-interactive flags (-y, -f) for commands. Avoid interactive tools like vi, nano, or any that require user input.
- If a tool isn't available, you can install it. Put scratch files in $HOME, outside the repository.

## Submission

{submission}
You CANNOT continue working in any way on this task after submitting.
</instructions>"""
CODE_SUBMIT = """\
When you've completed your work, submit it with this command, on its own, with one sentence saying what you changed in place of <what you changed>:

```bash
echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT && echo '<what you changed>'
```

Your working tree is the result. Do NOT commit, and remove any scratch file you left in the repository."""
REPORT_SUBMIT = """\
When you're done, write your report to $HOME/report.md and check it. Then submit it with this command, on its own:

```bash
echo COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT && cat $HOME/report.md
```
"""
# The implement role's first message. lane_agent.py fills in {where}, and has the code the task names read already.
IMPLEMENT_PROMPT = """\
Do one task in a git repository. {where}

How to work:
- The code the task names is read for you first. Do not read it again; use Read and Grep only for what is missing.
- Decide on the change, then make it with Edit. Make the smallest change that does all of the task, in the style of the code around it.
- {tests}
- Then run the examples and conditions the task states, together in one short `python3 -c` or shell command, and look at the output. Do not write test scripts or debug them. Let the code tell you what it does; do not work it out in your head.
- Stop when they are right: reply with one sentence saying what you changed, and no tool call. Do not go on testing what has passed, compare with the old code, reread the diff or check the formatting.
- Do not change files the task does not need, or existing tests unless the task asks for it. Do not commit. Put scratch files in $HOME. Commands must not wait for input.
{context}
<task>
{task}
</task>"""
TESTS_RUN = "After each change the tests that cover the code run by themselves, and the outcome is added to the result."
CHECK_RUNS = ("An acceptance check decides whether the work is accepted. It runs by itself after each change, and the outcome is added "
              "to the result. The check is: `{check}`")


def agent_prompt(role, task, context="", check=""):
    """The first message for lane_agent.py. Roles other than implement keep the rules of their pi template."""
    if role == "implement":
        out = IMPLEMENT_PROMPT.replace("{tests}", CHECK_RUNS.replace("{check}", check) if check else TESTS_RUN)
        return out.replace("{context}", f"\n{context}\n" if context else "").replace("{task}", task)
    t = ROLES[role]["template"]
    overview = t.splitlines()[0]
    rules = t[t.index("Rules:\n") + 7:].replace(PARTS_RULE + "\n", "").replace("End your final message", "End your report").strip()
    reports = ROLES[role]["writes"] == "none"
    submission = REPORT_SUBMIT if reports else CODE_SUBMIT.replace("'<what you changed>'", "'RESULT: <pass|fail|none> - <what you changed>'")
    flow = "1. Read the relevant files\n2. Do the work, running commands to check what you think" + ("\n3. Write the report" if reports else "")
    out = AGENT_PROMPT.replace("{overview}", overview).replace("{rules}", rules).replace("{workflow}", flow).replace("{submission}", submission)
    return out.replace("{context}", f"\n{context}\n" if context else "").replace("{task}", task)


def agent_thinking(thinking):
    """lane_agent.py's --thinking for start_tasks' thinking argument: "PLAN:STEP" caps the thinking of a reply that has
    something to work out (the first, and after a failure) and of any other reply."""
    level = str(thinking).strip().lower()
    return {"false": "off", "off": "off", "high": "on", "on": "on", "max": "on"}.get(level, "1024:512")


def build_prompt(role, task, context="", template=None):
    """The lane's first message: the role's template with the task and target context filled in.
    Plain replacement, so braces in a task or an edited template file are safe."""
    t = template if template is not None else ROLES[role]["template"]
    return t.replace("{context}", f"\n{context}\n" if context else "").replace("{task}", task)


async def enforce_writes(git, cwd, writes):
    """Apply a role's write policy to the working tree, staged. `git(*args, cwd=)` returns
    (returncode, output). "none" discards every change and reports it as stray_files; "tests"
    reverts changes outside test paths and lists them as reverted; "all" leaves the tree alone.
    Returns the fields to record."""
    if writes == "all":
        return {}
    await git("add", "-A", cwd=cwd)
    _, files = await git("-c", "core.quotePath=false", "diff", "--cached", "--no-renames", "--name-only", cwd=cwd)
    files = files.splitlines()
    if writes == "none":
        await git("reset", "-q", "--hard", cwd=cwd)
        await git("clean", "-qfdx", cwd=cwd)
        return {"stray_files": files[:50]} if files else {}
    if writes == "tests":
        outside = [f for f in files if not is_test_path(f)]
        for f in outside:
            if (await git("cat-file", "-e", f"HEAD:{f}", cwd=cwd))[0] == 0:
                await git("checkout", "-q", "HEAD", "--", f, cwd=cwd)  # modified or deleted
            else:
                await git("rm", "-q", "-f", "--", f, cwd=cwd)  # added
        return {"reverted": outside[:50]} if outside else {}
    return {}


THINKING_LEVELS = ("off", "minimal", "low", "medium", "high")


def thinking_level(thinking):
    """pi's --thinking level for start_tasks' thinking argument: True is medium (THINK_BUDGET
    tokens of thinking per reply), False is off, or a level name (budgets in SETTINGS_JSON)."""
    if thinking is True or thinking is None:
        return "medium"
    if thinking is False:
        return "off"
    level = str(thinking).strip().lower()
    return level if level in THINKING_LEVELS else "medium"


def tail(text, lines=20, chars=1500):
    """The last `lines` lines of text, at most `chars` characters."""
    return "\n".join((text or "").strip().splitlines()[-lines:])[-chars:]
# Weights served (tune.py measured the variants on this GPU, results/tune.json):
#   "fp8"    NVIDIA's bf16 checkpoint quantized to FP8 as it loads (31 GB of weights), with the
#            experts run by Marlin as weight-only FP8 (bf16 activations): 8% faster per lane than
#            the default Triton W8A8 experts, which have no tuned config for the L40S. KV cache
#            1.27M tokens, so 8 lanes fit at the full 131,072-token context.
#   "w4a16"  QubridAI's int4 copy of the same model (compressed-tensors, group 64; 18 GB), on the
#            weights volume at W4 (tune.py::fetch_w4a16 downloads it; weights only, no code).
#            1.3-1.4x faster per lane and a 3.1M-token KV cache. Served since benchmark round 4
#            (2026-12-21): 10 of 20 lanes verified against 8 of 20 for "fp8"; neither built the whole feature.
MODEL = "w4a16"
W4 = "/weights/cascade3-w4a16"
WEIGHTS = {
    "fp8": [MP, "--dtype", "bfloat16", "--quantization", "fp8", "--trust-remote-code", "--moe-backend", "marlin"],
    "w4a16": [W4, "--dtype", "bfloat16"],
}
# No --gpu-memory-utilization: vLLM 0.35 sizes its extensible KV cache from the memory measured
# after warmup, and the old 0.90 left 11.87 GiB free while the cache got 6.15 GiB (509 blocks).
# Sampling follows the model card (temperature 1.0, top_p 0.95); pi sends neither.
SERVE = [
    "vllm", "serve", *WEIGHTS[MODEL], "--served-model-name", "nemotron-cascade-3", "--host", "127.0.0.1",
    "--port", "8000", "--max-model-len", "131072", "--enable-prefix-caching",
    "--enable-mamba-shared-prefix-checkpoint", "--mamba-ssm-cache-dtype", "float32",
    "--max-num-batched-tokens", "16384", "--max-num-seqs", "64",
    "--enable-auto-tool-choice", "--tool-call-parser", "qwen3_coder",
    "--reasoning-parser", "nano_v3", "--reasoning-parser-plugin", f"{MP}/scripts/nano_v3_reasoning_parser.py",
    "--generation-config", "vllm",
    "--override-generation-config", json.dumps({"temperature": 1.0, "top_p": 0.95, "top_k": -1}),
    "--enable-prompt-tokens-details",
    "--reasoning-config", json.dumps({"reasoning_start_str": "<think>", "reasoning_end_str": THINK_END}),
]
INSTRUCTIONS = """pi-lanes runs coding tasks in parallel "lanes": each is a mini-swe-agent style bash agent on
Nemotron-Labs Cascade-3 (an open 30B mixture-of-experts model; NVIDIA reports 75.7 on
SWE-bench Verified) in a fresh clone,
on one shared GPU. Use it to hand off well-specified, testable coding work cheaply; keep design,
review and merging yourself.
It is a bug fixer: small fixes and small functions from a clear report, with a test as the check. It fails at
writing a whole module from a long spec; write the outline yourself and send one function per task.

Workflow (every input and output goes by git reference; never paste code into an argument):
0. Call warm() as soon as you decide to delegate: after 15 idle minutes the GPU is off, and it
   takes 3-4 minutes to start while you prepare the tasks.
1. Push the state to start from: `git push origin HEAD:wip/<name>`. Lanes clone public GitHub
   repositories, and private ones when the server has a read token.
2. start_tasks(repo="<https clone URL>", ref="wip/<name>", tasks=["<one sentence each>"],
   check="<test command, e.g. python -m pytest -q tests/test_x.py>", attempts=1).
   Name the files or tests in each task. The server adds standing rules (minimal change, run
   tests, no commit). Use attempts=2-3 when unsure; each attempt is an independent lane.
3. wait_all(job_ids) until "running" is empty; each call waits up to 55 s. At most 16 lanes run
   at once; the rest wait as "queued", and a lane's timeout starts only when it runs. A row has result
   (pass/fail from your check, else the model's own claim), summary, sha, diffstat, files and a
   `fetch` command.
4. For a row you want, run its `fetch` command (it needs PI_LANES_TOKEN in the environment, or
   a proxy that adds the token), review `git diff HEAD lanes/<job_id>`, then merge. Among passing
   attempts, prefer the smallest diffstat.

For a whole task, ship_task(repo, task, ref, check) runs the steps itself: a test lane writes
acceptance tests, implement lanes work until they pass, a review lane reads the result and one fix
lane answers it. Still review the diff before merging: the tests were written by the same model.

Roles: start_tasks(role=...) picks a prompt and a tool set. implement (default) edits anything.
test may only leave changes under test paths; the rest is reverted and listed in `reverted`.
review, security and ideate get read-only tools (read, grep, find, ls, bash), make no commit and
return their findings as `report`. Give them target="<job_id>" to read a lane's commit (diffed
against its start), or target="<branch or SHA>" to read that ref (diffed against ref, if given).
implement and test take a target too and build on it; their bundle carries the target lane's
commit as well, so one fetch gets both.

When a lane fails, the row says why: check_tail (last 20 lines of your check), exit_code,
stop_reason of the model's last reply (length = cut off at the 32768-token reply cap; error =
the request failed, see error_message), tool_calls and tool_errors by tool, and, when something
looks wrong, stderr_tail and last_tool_error. get_task(job_id) always has those, plus the final
message; include_diff=True adds the patch. Each row's `log` command downloads the lane's full pi
event stream (JSONL). Retry with a sharper task, or do it yourself. sandbox_repo() makes a test repo.
"""
SANDBOX_FILES = {
    "calc.py": 'def add(a, b):\n    return a + b\n\n\ndef mean(xs):\n    return sum(xs) / len(xs) + 1\n',
    "test_calc.py": ("from calc import add, mean\n\n\ndef test_add():\n    assert add(2, 3) == 5\n\n\n"
                     "def test_mean():\n    assert mean([1, 2, 3]) == 2\n"),
}


def summarize_events(lines):
    """Turn pi's JSONL event stream into counts, the stop reasons of the model's replies, the
    last tool error and the final assistant text."""
    import json

    turns, tools, errs, final, usage = 0, {}, {}, "", {"input": 0, "cacheRead": 0, "output": 0}
    stops, stop, err_msg, tool_err, compactions = {}, "", "", "", 0
    for ln in lines:
        try:
            ev = json.loads(ln)
        except ValueError:
            continue
        if not isinstance(ev, dict):
            continue
        t = ev.get("type")
        if t == "turn_end":
            turns += 1
        elif t == "tool_execution_end":
            name = ev.get("toolName", "?")
            tools[name] = tools.get(name, 0) + 1
            if ev.get("isError"):
                errs[name] = errs.get(name, 0) + 1
                res = ev.get("result")
                body = res.get("content") if isinstance(res, dict) else res
                if isinstance(body, list):
                    body = " ".join(c.get("text", "") for c in body if isinstance(c, dict))
                tool_err = f"{name}: {body}"[:500]
        elif t == "message_end":
            msg = ev.get("message") or {}
            if msg.get("role") == "assistant":
                for k in usage:
                    usage[k] += (msg.get("usage") or {}).get(k, 0) or 0
                stop = msg.get("stopReason") or "?"
                stops[stop] = stops.get(stop, 0) + 1
                err_msg = (msg.get("errorMessage") or "")[:500]
                text = [c.get("text", "") for c in msg.get("content") or [] if isinstance(c, dict) and c.get("type") == "text"]
                if any(text):
                    final = "".join(text)
        elif t == "auto_retry_end" and not ev.get("success"):
            err_msg = f"retries failed: {ev.get('finalError') or ''}"[:500]
        elif t == "compaction_end":
            compactions += 1
            if ev.get("errorMessage"):
                err_msg = f"compaction failed: {ev['errorMessage']}"[:500]
    return {"turns": turns, "tool_calls": tools, "tool_errors": errs, "last_tool_error": tool_err,
            "stop_reason": stop, "stop_reasons": stops, "error_message": err_msg, "compactions": compactions,
            "final_message": final, "usage": usage}


async def run_capturing(p, timeout_s, drain_s=15):
    """Wait for process `p` (started with start_new_session=True and piped stdout and stderr) for
    up to timeout_s seconds, reading its output as it comes, so a lane killed at its timeout keeps
    the events it wrote. On timeout the whole process group is killed.
    Returns (stdout, stderr, timed_out)."""
    import asyncio
    import signal

    bufs = ([], [])

    async def pump(stream, buf):
        while chunk := await stream.read(1 << 16):
            buf.append(chunk)

    readers = [asyncio.create_task(pump(p.stdout, bufs[0])), asyncio.create_task(pump(p.stderr, bufs[1]))]
    timed_out = False
    try:
        await asyncio.wait_for(p.wait(), timeout_s)
    except asyncio.TimeoutError:
        timed_out = True
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        await p.wait()
    # a child that outlives pi (a server the agent started) can hold the pipes open
    done, pending = await asyncio.wait(readers, timeout=drain_s)
    for t in pending:
        t.cancel()
    return b"".join(bufs[0]), b"".join(bufs[1]), timed_out


def parse_result(final):
    m = None
    for m in re.finditer(r"RESULT:\s*(pass|fail|none)\b\s*[-:]*\s*(.*)", final or "", re.IGNORECASE):
        pass
    if not m:
        return "unknown", (final or "").strip().splitlines()[-1][:300] if final else ""
    return m.group(1).lower(), m.group(2).strip()[:300]


def git_env(token):
    """Environment for root-owned git processes; the token travels as an extra HTTP header."""
    import base64

    env = {"PATH": os.environ["PATH"], "HOME": "/root", "LANG": "C.UTF-8", "GIT_TERMINAL_PROMPT": "0"}
    if token:
        basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        env |= {"GIT_CONFIG_COUNT": "1", "GIT_CONFIG_KEY_0": "http.https://github.com/.extraheader",
                "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {basic}"}
    return env


@app.cls(image=image, gpu="L40S", cpu=8, memory=65536, timeout=4 * 3600, volumes={"/weights": weights, BUNDLES: bundle_vol},
         secrets=[modal.Secret.from_name("pi-lanes-github")],
         scaledown_window=900, max_containers=1)
@modal.concurrent(max_inputs=100)
class Lanes:
    @modal.enter()
    def start(self):
        import subprocess
        import urllib.request

        os.makedirs(f"{PI_DIR}/roles", exist_ok=True)
        with open(f"{PI_DIR}/models.json", "w") as f:
            f.write(MODELS_JSON)
        with open(f"{PI_DIR}/settings.json", "w") as f:
            f.write(SETTINGS_JSON)
        for name, r in ROLES.items():
            with open(f"{PI_DIR}/roles/{name}.md", "w") as f:
                f.write(r["template"])
        with open(EXCLUDES, "w") as f:
            f.write("__pycache__/\n*.pyc\n.pytest_cache/\n.venv/\nnode_modules/\n*.egg-info/\n")
        # PI_DIR stays root's: each lane gets its own copy, so none can change the next one's settings
        tok = os.environ.get("GITHUB_TOKEN", "")
        self.gh_token = tok if tok.startswith(("github_pat_", "ghp_", "ghs_")) else ""
        self.t0 = time.time()
        self.log = open("/tmp/vllm.log", "w")  # noqa: SIM115 -- open for the server process lifetime
        self.proc = subprocess.Popen(SERVE, stdout=self.log, stderr=subprocess.STDOUT)
        while time.time() - self.t0 < 1500:
            if self.proc.poll() is not None:
                raise RuntimeError("vLLM exited during startup; see /tmp/vllm.log")
            try:
                if urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=5).status == 200:
                    break
            except OSError:
                pass
            time.sleep(2)
        self.ready_s = round(time.time() - self.t0, 1)
        self.jobs = {}
        self.base_url = ""
        print(f"vLLM ready in {self.ready_s} s; private-clone token {'on' if self.gh_token else 'off'}", flush=True)

    async def git(self, *args, cwd=None, timeout=600):
        import asyncio

        # this runs as root in a clone the lane can write: run no hook or monitor the lane put there
        p = await asyncio.create_subprocess_exec("git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false",
                                                 *args, cwd=cwd, env=git_env(self.gh_token),
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(p.communicate(), timeout)
        return p.returncode, out.decode(errors="replace")

    async def run_job(self, spec):
        """One lane: clone, check out ref (and target), run pi in its role, enforce the role's write
        policy, run the check, commit, bundle, and save the event log. `spec` is a job dict made
        by the front door's start_tasks."""
        import asyncio
        import shutil
        import tempfile

        job_id, task, repo, ref = spec["job_id"], spec["task"], spec["repo"], spec["ref"]
        role = spec.get("role") or "implement"
        target, check = spec.get("target") or "", spec.get("check") or ""
        job = self.jobs[job_id]
        work = tempfile.mkdtemp(prefix=f"lane-{job_id}-")
        cwd = os.path.join(work, "repo")
        out = err = b""
        cout = ""
        user = None

        async def give_to_user():  # root's git commands leave root-owned files behind
            ch = await asyncio.create_subprocess_exec("chown", "-R", f"{user}:{user}", work)
            await ch.wait()

        try:
            if repo:
                # only the ref's own history: a clone with every branch handed a lane the finished
                # solution from main, and its acceptance tests were written against it (2026-12-22)
                os.makedirs(cwd)
                await self.git("init", "-q", cwd=cwd)
                await self.git("remote", "add", "origin", repo, cwd=cwd)
                rc, o = await self.git("fetch", "-q", "--depth", "50", "origin", ref or "HEAD", cwd=cwd)
                if rc:  # a short SHA cannot be fetched by name; fetch the branches and look it up
                    rc, o = await self.git("fetch", "-q", "--depth", "50", "origin",
                                           "+refs/heads/*:refs/remotes/origin/*", cwd=cwd)
                    if rc:
                        raise RuntimeError(f"git fetch failed: {o[-1500:]}")
                    rc, o = await self.git("checkout", "-q", ref, cwd=cwd)
                else:
                    rc, o = await self.git("checkout", "-q", "FETCH_HEAD", cwd=cwd)
                if rc:
                    raise RuntimeError(f"cannot check out {ref or 'HEAD'}: {o[-1500:]}")
            else:
                os.makedirs(cwd)
                await self.git("init", "-q", cwd=cwd)
                await self.git("commit", "-q", "--allow-empty", "-m", "empty", cwd=cwd)
            for k, v in (("user.email", "lane@pi-lanes"), ("user.name", "pi-lanes"), ("core.excludesFile", EXCLUDES)):
                await self.git("config", k, v, cwd=cwd)
            _, start = await self.git("rev-parse", "HEAD", cwd=cwd)
            start = start.strip()
            context = ""
            if spec.get("target_bundle"):
                # a lane's commit: fetch it from its bundle; its prerequisite is the commit checked out above
                rc, o = await self.git("fetch", "-q", spec["target_bundle"], spec["target_branch"], cwd=cwd)
                rc2, o2 = await self.git("checkout", "-q", "FETCH_HEAD", cwd=cwd) if rc == 0 else (rc, "")
                if rc or rc2:
                    raise RuntimeError(f"cannot read lane {target}: {(o + o2)[-1500:]}")
                _, stat = await self.git("diff", "--shortstat", start, "HEAD", cwd=cwd)
                context = (f"The work to read is lane {target}'s change, checked out here: run "
                           f"`git diff {start[:12]} HEAD` to see it ({stat.strip() or 'no changes'}).")
            elif target:
                rc, o = await self.git("fetch", "--depth", "50", "origin", target, cwd=cwd)
                rc2, o2 = await self.git("checkout", "-q", "FETCH_HEAD" if rc == 0 else target, cwd=cwd)
                if rc2:
                    raise RuntimeError(f"cannot check out target {target}: {(o + o2)[-1500:]}")
                if ref:
                    rc, mb = await self.git("merge-base", start, "HEAD", cwd=cwd)
                    base = mb.strip() if rc == 0 else start
                    _, stat = await self.git("diff", "--shortstat", base, "HEAD", cwd=cwd)
                    context = (f"The work to read is `{target}`, checked out here: run `git diff {base[:12]} HEAD` "
                               f"to see its changes against `{ref}` ({stat.strip() or 'no changes'}).")
                else:
                    context = f"The code to read is `{target}`, checked out here."
            if repo:  # everything the lane needs is checked out: leave it no way back to the other branches
                await self.git("remote", "remove", "origin", cwd=cwd)
                fetch_head = os.path.join(cwd, ".git", "FETCH_HEAD")  # it names the URL
                if os.path.exists(fetch_head):
                    os.remove(fetch_head)
            _, base = await self.git("rev-parse", "HEAD", cwd=cwd)
            job["base_sha"] = base.strip()
            # the commit origin has under this lane: its bundle carries everything above it, so a lane built
            # on a lane built on a lane can still be checked out, and fetched with one bundle
            job["origin_sha"] = start if spec.get("target_bundle") else job["base_sha"]

            if getattr(self, "slots", None) is None:
                self.slots = asyncio.Semaphore(MAX_LANES)
                self.users = asyncio.Queue()
                for u in LANE_USERS:
                    self.users.put_nowait(u)
            env = {"PATH": os.environ["PATH"], "HOME": work, "PI_CODING_AGENT_DIR": PI_DIR, "LANG": "C.UTF-8"} | BROWSER_ENV
            tools = ROLES[role]["tools"]
            gate = spec.get("gate") or (check if ROLES[role]["writes"] == "all" else "")
            if gate:
                env["PI_LANES_GATE"] = gate
            if spec.get("team"):
                teamdir = os.path.join(TEAMS, spec["team"])
                os.makedirs(teamdir, exist_ok=True)
                shutil.chown(TEAMS, group="lanes")
                os.chmod(TEAMS, 0o710)
                shutil.chown(teamdir, group="lanes")
                os.chmod(teamdir, 0o2770)
                env |= {"PI_LANES_TEAM_DIR": teamdir, "PI_LANES_NAME": f"{role}-{job_id[:4]}"}
                tools += "," + TEAM_TOOLS
            async with self.slots:
                job["queued_s"] = round(time.time() - job["started"], 1)
                job["status"] = "running"
                await self.save(job_id)
                user = await self.users.get()
                env["PI_CODING_AGENT_DIR"] = shutil.copytree(PI_DIR, os.path.join(work, ".pi-agent"))  # its own copy
                await give_to_user()  # the work dir is mode 700, so this user alone can enter it
                # extra_groups always: left out, a lane keeps the supplementary groups of root
                as_user = {"user": user, "group": user, "extra_groups": ["lanes"] if spec.get("team") else [],
                           "umask": 0o002 if spec.get("team") else 0o022}
                if spec.get("agent") == "pi":
                    cmd = ["pi", "--mode", "json", "--no-session", "-e", f"{EXT_DIR}/lane_ext.js",
                           "--provider", "lane", "--model", "nemotron-cascade-3",
                           "--thinking", thinking_level(spec.get("thinking", True)), "--tools", tools,
                           build_prompt(role, task, context)]
                else:
                    limit = spec.get("timeout_s", LANE_TIMEOUT_S)      # the agent stops by itself a little before the server stops it
                    how = ["--task", task, "--time", str(max(limit - 30, limit * 0.9))] if role == "implement" else ["--tools", "bash"]
                    cmd = ["python3", AGENT, "--thinking", agent_thinking(spec.get("thinking", True)), *how,
                           agent_prompt(role, task, context, gate)]
                p = await asyncio.create_subprocess_exec(*cmd, cwd=cwd, env=env, **as_user,
                                                         stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
                                                         start_new_session=True)
                out, err, timed_out = await run_capturing(p, spec.get("timeout_s", LANE_TIMEOUT_S))
                job["exit_code"] = None if timed_out else p.returncode
                if timed_out:
                    job["timed_out"] = True
                job.update(summarize_events(out.decode(errors="replace").splitlines()))
                job["result"], job["summary"] = parse_result(job["final_message"])
                job["stderr_tail"] = tail(err.decode(errors="replace"), 30, 1500)

            # a lane told not to commit sometimes does: fold its commits back into uncommitted changes, or they
            # are missing from the result and escape the role's write policy
            rc, o = await self.git("reset", "-q", "--soft", job["base_sha"], cwd=cwd)
            if rc:
                raise RuntimeError(f"cannot return to the start commit: {o[-800:]}")
            writes = ROLES[role]["writes"]
            if writes != "all":
                job.update(await enforce_writes(self.git, cwd, writes))
            await give_to_user()
            if check:
                c = await asyncio.create_subprocess_exec("bash", "-lc", check, cwd=cwd, env=env, **as_user,
                                                         stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
                try:
                    co, _ = await asyncio.wait_for(c.communicate(), 600)
                    cout = co.decode(errors="replace")
                    job["result"] = "pass" if c.returncode == 0 else "fail"
                    job["check_tail"] = tail(cout)
                except asyncio.TimeoutError:
                    c.kill()
                    job["result"] = "fail"
                    job["check_tail"] = "check timed out after 600 s"
                if job.get("timed_out") and job["result"] == "pass":
                    job["note"] = ("passed after timeout: the agent was killed at timeout_s, and the check "
                                   "passed on what it had left")
                if writes == "none":  # the check may have left files too
                    await enforce_writes(self.git, cwd, writes)

            await self.git("add", "-A", cwd=cwd)
            _, stat = await self.git("diff", "--cached", "--shortstat", cwd=cwd)
            job["diffstat"] = stat.strip()
            _, files = await self.git("diff", "--cached", "--name-only", cwd=cwd)
            job["files"] = files.splitlines()
            _, added = await self.git("diff", "--cached", "--name-only", "--diff-filter=A", cwd=cwd)
            job["added"] = added.splitlines()
            if writes == "none" or not job["files"]:
                job["status"] = "done"
                job["branch"] = None
                return
            await self.git("commit", "-q", "-m", f"lane {job_id}: {task[:72]}", "-m", job["summary"] or "", cwd=cwd)
            _, sha = await self.git("rev-parse", "HEAD", cwd=cwd)
            job["sha"] = sha.strip()
            _, diff = await self.git("show", "--binary", "--format=", "HEAD", cwd=cwd)
            job["_diff"] = diff[:INLINE_DIFF]
            job["diff_len"] = len(diff)
            # a thin bundle: the lane commits, with the commit cloned from origin as its prerequisite
            branch = f"lanes/{job_id}"
            await self.git("branch", "-f", branch, "HEAD", cwd=cwd)
            path = f"{BUNDLES}/{job_id}.bundle"
            rc, o = await self.git("bundle", "create", path, branch, f"^{job['origin_sha']}", cwd=cwd)
            if rc == 0:
                job["branch"] = branch
                job["bundle_bytes"] = os.path.getsize(path)
            else:
                job["bundle_error"] = o[-800:]
            job["status"] = "done"
        except Exception as e:  # noqa: BLE001 -- the job reports its own failure
            job["status"] = "error"
            job["error"] = repr(e)
        finally:
            job["seconds"] = round(time.time() - job["started"], 1)
            shutil.rmtree(work, ignore_errors=True)
            if user:
                self.users.put_nowait(user)
            try:
                job["log_bytes"] = await asyncio.to_thread(write_log, job_id, out, err, cout, job)
                await asyncio.to_thread(bundle_vol.commit)
            except Exception as e:  # noqa: BLE001 -- a log that cannot be saved must not lose the row
                job["log_error"] = repr(e)
            await self.save(job_id)

    async def save(self, job_id):
        await jobs_dict.put.aio(job_id, dict(self.jobs[job_id]))

    @modal.method()
    async def run_batch(self, jobs: list) -> int:
        """Run lanes concurrently; each job is a dict made by the front door's start_tasks."""
        import asyncio

        if any(j["repo"].startswith(BUNDLES) or j.get("target_bundle") for j in jobs):
            await asyncio.to_thread(bundle_vol.reload)
        for j in jobs:
            self.jobs[j["job_id"]] = queued_record(j)
        await asyncio.gather(*[self.run_job(j) for j in jobs])
        return len(jobs)

    @modal.method()
    async def run_ship(self, spec: dict) -> None:
        """The whole pipeline for one task; see ship()."""
        await ship_on(self, spec)

    @modal.method()
    def ping(self) -> dict:
        return {"ready_s": self.ready_s, "jobs": len(self.jobs), "private_clone_token": bool(self.gh_token)}

    @modal.method()
    def status(self, lines: int = 40, grep: str = "") -> dict:
        """The worker's state and the last lines of the vLLM server log (throughput, KV cache use,
        errors), optionally only lines containing `grep`."""
        with open("/tmp/vllm.log", errors="replace") as f:
            log = f.read().splitlines()
        if grep:
            log = [ln for ln in log if grep in ln]
        running = [j for j, v in self.jobs.items() if v.get("status") in ("queued", "running")]
        return {"ready_s": self.ready_s, "uptime_s": round(time.time() - self.t0), "running": running,
                "vllm_log": "\n".join(log[-max(1, min(lines, 400)):])[-20000:]}


def make_sandbox():
    import subprocess
    import uuid

    path = f"{BARE}/{uuid.uuid4().hex[:8]}.git"
    seed = path + ".seed"
    os.makedirs(seed)
    for name, body in SANDBOX_FILES.items():
        with open(os.path.join(seed, name), "w") as f:
            f.write(body)
    for cmd in (["git", "init", "-q", "--bare", "-b", "main", path], ["git", "-C", seed, "init", "-q", "-b", "main"],
                ["git", "-C", seed, "add", "-A"],
                ["git", "-C", seed, "-c", "user.email=s@s", "-c", "user.name=s", "commit", "-q", "-m", "seed"],
                ["git", "-C", seed, "push", "-q", path, "main"]):
        subprocess.run(cmd, check=True, env=git_env(""))
    return path


def gate_command(tests_sha, test_files, check, new=None):
    """The command an implementer may not stop against: the test lane's files put back as that lane
    wrote them (so editing them does not help), then the ones it added (`new`; all of them when None)
    run with pytest or node, then the caller's check. An existing test file it only edited is not run
    here: it may need a server or a browser that the gate does not set up. "" when there is nothing to run."""
    q = [shlex.quote(f) for f in test_files]
    restore = f"git checkout -q {tests_sha} -- {' '.join(q)}" if q else "true"
    ran = q if new is None else [shlex.quote(f) for f in new]
    py = [f for f in ran if f.strip("'").endswith(".py")]
    js = [f for f in ran if re.search(r"\.[cm]?js'?$", f)]
    runs = ([f"python -m pytest -q {' '.join(py)}"] if py else []) + ([f"node --test {' '.join(js)}"] if js else [])
    if check:
        runs.append(f"{{ {check}; }}")
    return " && ".join([restore, *runs]) if runs else ""


def passed(job):
    return job.get("status") == "done" and job.get("result") == "pass" and bool(job.get("branch"))


def diff_size(job):
    return sum(int(n) for n in re.findall(r"(\d+) (?:insertion|deletion)", job.get("diffstat") or ""))


async def ship(spec, lane, save):
    """One task from start to verified commit: a test lane writes acceptance tests from the task
    alone; `attempts` implement lanes build on its commit, each gated on those tests; a review lane
    reads the smallest passing one; a failing review gets one fix lane, gated the same way.
    `lane(job)` runs one job and returns its record; `save(record)` stores the pipeline's row."""
    import asyncio

    task, check = spec["task"], spec.get("check") or ""
    record = queued_record(spec) | {"status": "running", "stages": {}}
    keep = {k: spec[k] for k in ("thinking", "timeout_s")}

    def job(role, task, **fields):
        return keep | {"job_id": uuid.uuid4().hex[:12], "role": role, "task": task, "check": "", "started": time.time(),
                       "repo": spec["repo"], "ref": spec["ref"], "team": spec["job_id"]} | fields

    def on(done):
        fields, problem = resolve_target(done["job_id"], "", "", lambda _: done["record"])
        if problem:
            raise RuntimeError(problem)
        return fields

    async def stage(name, jobs):
        record["stages"][name] = [j["job_id"] for j in jobs]
        await save(record)
        return [{"job_id": j["job_id"], "record": r} for j, r in zip(jobs, await asyncio.gather(*map(lane, jobs)))]

    try:
        (tests,) = await stage("test", [job("test", (
            "Write acceptance tests for this task, which other agents will implement afterwards: they must "
            f"fail on the current code and pass once the task is done. Test behavior, not wording. Task: {task}"),
            timeout_s=min(spec["timeout_s"], TEST_TIMEOUT_S))])
        t = tests["record"]
        base, files, gate = {}, [], check
        if t.get("branch"):
            base, files = on(tests), t["files"]
            gate = gate_command(t["sha"], files, check, t.get("added"))
        note = f" Acceptance tests are in {', '.join(files)}; do not edit them." if files else ""
        impls = await stage("implement", [job("implement", task + note, gate=gate, check=gate, **base)
                                          for _ in range(max(1, min(spec.get("attempts") or 2, MAX_LANES)))])
        good = sorted((i for i in impls if passed(i["record"])), key=lambda i: diff_size(i["record"]))
        if not good:
            raise RuntimeError("no implement lane passed the gate")
        best = good[0]
        (review,) = await stage("review", [job("review", f"Review the change made for this task: {task}", **on(best))])
        verdict = review["record"]
        record["review"] = (verdict.get("final_message") or "")[-4000:]
        if verdict.get("status") != "done":
            record["note"] = "the review lane did not run, so nothing reviewed this change"
        if verdict.get("result") == "fail":
            (fix,) = await stage("fix", [job("implement", (
                f"A reviewer found blocking problems in the change for this task: {task}\nFix them. "
                f"The review:\n{record['review']}"), gate=gate, check=gate, **on(best))])
            if passed(fix["record"]):
                best = fix
            else:
                record["note"] = "the review failed and the fix lane did not pass; this is the unfixed change"
        won = best["record"]
        record.update({"result": "pass", "winner": best["job_id"], "branch": won.get("branch"),
                       "sha": won.get("sha"), "files": won.get("files"), "diffstat": won.get("diffstat"),
                       "summary": won.get("summary"), "final_message": won.get("final_message")})
        if not base:
            record["note"] = "the test lane left no tests, so the gate was only the caller's check"
        if not gate:
            record["result"] = "none"
        record["status"] = "done"
    except Exception as e:  # noqa: BLE001 -- the pipeline reports its own failure
        record.update({"status": "error", "error": repr(e), "result": "fail"})
    record["seconds"] = round(time.time() - spec["started"], 1)
    await save(record)


async def ship_on(box, spec):
    """ship() with its lanes run on the worker `box`."""
    async def lane(job):
        await jobs_dict.put.aio(job["job_id"], queued_record(job))
        box.jobs[job["job_id"]] = queued_record(job)
        await box.run_job(job)
        return box.jobs[job["job_id"]]

    async def save(record):
        box.jobs[spec["job_id"]] = record
        await box.save(spec["job_id"])

    await ship(spec, lane, save)


def queued_record(spec):
    """The first state of a job, as start_tasks stores it and the worker takes it over."""
    return {"status": "queued", "task": spec["task"], "repo": spec["repo"], "ref": spec["ref"],
            "role": spec.get("role") or "implement", "target": spec.get("target") or "", "started": spec["started"]}


async def settle(job_id, job, get, put, outcome):
    """A job still marked running whose Modal call is over was lost with its container (stopped, crashed or
    out of memory), and nobody else will ever update its row: record that, so a caller does not wait forever.
    `outcome(call_id)` is "running", "done" or an error text; None when it cannot be told."""
    if not job or job.get("status") not in ("queued", "running"):
        return job
    call_id = await get(f"call:{job_id}")
    state = await outcome(call_id) if call_id else None
    if state in (None, "running"):
        return job
    job = await get(job_id) or job  # it may have finished between the two reads
    if job.get("status") in ("queued", "running"):
        why = "" if state == "done" else f": {state}"
        job = job | {"status": "error", "error": f"the GPU container ended before this job did{why}. Start it again."}
        await put(job_id, job)
    return job


async def call_outcome(call_id):
    try:
        await modal.FunctionCall.from_id(call_id).get.aio(timeout=0)
        return "done"
    except (TimeoutError, modal.exception.TimeoutError):
        return "running"
    except modal.exception.OutputExpiredError:
        return "done"
    except (modal.exception.ConnectionError, modal.exception.InternalError):
        return None
    except Exception as e:  # noqa: BLE001 -- the call's own failure is raised here, whatever its type
        return repr(e)[:300]


def resolve_target(target, repo, ref, lookup):
    """Turn start_tasks' target into the fields a lane needs. A 12-hex target names a lane job
    (`lookup` returns its record, or None); anything else is a git ref in `repo`.
    Returns (fields, error); fields override repo and ref for a lane target."""
    if not target:
        return {}, None
    if re.fullmatch(JOB_ID, target):
        tj = lookup(target)
        if tj is None:
            return None, f"unknown target lane {target}"
        if not tj.get("branch") or not tj.get("base_sha"):
            return None, f"lane {target} left no commit to read (status {tj.get('status')}, files {tj.get('files') or []})"
        if not tj.get("repo"):
            return None, f"lane {target} started from an empty repository; there is nothing to clone under it"
        return {"target": target, "repo": tj["repo"], "ref": tj.get("origin_sha") or tj["base_sha"], "target_branch": tj["branch"],
                "target_bundle": f"{BUNDLES}/{target}.bundle"}, None
    if not repo:
        return None, "a ref target needs repo"
    return {"target": target, "repo": repo, "ref": ref}, None


def write_log(job_id, out, err, check_out, job):
    """Save a lane's pi JSONL event stream to the bundles volume, closed by one pi_lanes_harness
    record that holds the full stderr and check output. Returns the file size."""
    import json

    os.makedirs(LOGS, exist_ok=True)
    if len(out) > MAX_LOG:  # message_end carries every complete message; the deltas can go
        out = b"\n".join(ln for ln in out.split(b"\n") if not re.match(rb'\{\s*"type"\s*:\s*"message_update"', ln))
        if len(out) > MAX_LOG:  # still too big: keep the newest whole lines
            out = out[-MAX_LOG:].split(b"\n", 1)[-1]
    rec = {"type": "pi_lanes_harness", "job_id": job_id, "role": job.get("role"), "status": job.get("status"),
           "exit_code": job.get("exit_code"), "timed_out": job.get("timed_out", False), "error": job.get("error"),
           "stderr": err.decode(errors="replace")[-200_000:], "check_output": (check_out or "")[-200_000:]}
    path = f"{LOGS}/{job_id}.jsonl"
    with open(path, "wb") as f:
        if out:
            f.write(out if out.endswith(b"\n") else out + b"\n")
        f.write((json.dumps(rec) + "\n").encode())
    return os.path.getsize(path)


# Row fields, in the order a caller reads them. Every row has these when they are set.
KEEP = ("role", "target", "status", "queued_s", "result", "summary", "check_tail", "stop_reason", "error_message",
        "exit_code", "timed_out", "turns", "tool_calls", "tool_errors", "stop_reasons", "compactions", "usage", "branch",
        "sha", "diffstat", "files", "reverted", "stray_files", "note", "seconds", "bundle_error", "error", "log_error", "stages", "winner", "review")
# Diagnostics added to a row that looks wrong, and always to get_task.
DIAG = ("stderr_tail", "last_tool_error")
READ_ONLY_REPORT = 8000


def looks_wrong(job):
    """True when a lane's row should carry its diagnostics: it failed, errored, was cut off or
    killed, or ended without a word."""
    return (job.get("status") == "error" or job.get("result") in ("fail", "unknown")
            or (job.get("timed_out") and job.get("result") != "pass")
            or job.get("exit_code") not in (0, None) or job.get("stop_reason") in ("length", "error", "aborted")
            or not job.get("final_message"))


def row(job_id, job, base_url, include_diff=False, full=False):
    """The view of a job that the caller reads: compact in wait_all, full (diagnostics and the
    final message) in get_task."""
    out = {"job_id": job_id} | {k: job[k] for k in KEEP if job.get(k) not in (None, "", [], {})}
    if not out.get("compactions"):
        out.pop("compactions", None)
    if out.get("check_tail") and job.get("result") == "pass" and not full:
        out["check_tail"] = out["check_tail"].splitlines()[-1][:200]
    if full or (job.get("status") in ("done", "error") and looks_wrong(job)):
        out |= {k: job.get(k) or "" for k in DIAG}
        out["exit_code"] = job.get("exit_code")
    curl = 'curl -sfH "Authorization: Bearer $PI_LANES_TOKEN"'
    if job.get("branch"):
        src = job.get("winner") or job_id  # a ship row has no bundle of its own
        out["fetch"] = (f"{curl} -o /tmp/{src}.bundle "
                        f"{base_url}/bundle/{src} && git fetch /tmp/{src}.bundle {job['branch']}:{job['branch']}")
    if job.get("log_bytes"):
        out["log"] = f"{curl} -o /tmp/{job_id}.jsonl {base_url}/log/{job_id}"
    if ROLES.get(job.get("role") or "implement", {}).get("writes") == "none" and job.get("final_message"):
        out["report"] = job["final_message"][-READ_ONLY_REPORT:]
    elif full:
        out["final_message"] = (job.get("final_message") or "")[-3000:]
    d = job.get("_diff", "")
    if d and (include_diff or not job.get("branch")):
        out["diff"] = d
        if job.get("diff_len", 0) > len(d):
            out["diff_truncated_from"] = job["diff_len"]
    return out


@app.function(image=front_image, volumes={BUNDLES: bundle_vol}, secrets=[modal.Secret.from_name("pi-lanes-auth")],
              scaledown_window=300, timeout=600)
@modal.concurrent(max_inputs=50)
@modal.asgi_app()
def front():
    """The MCP endpoint and the bundle and log routes. It runs on a small CPU container, so connecting and
    listing tools never start the GPU; only start_tasks does, through spawn."""
    import asyncio
    import json
    import secrets as pysecrets

    from mcp.server.mcpserver import MCPServer
    from mcp.server.transport_security import TransportSecuritySettings

    token = os.environ["PI_LANES_TOKEN"]
    state = {"base_url": URL}
    mcp = MCPServer("pi-lanes", instructions=INSTRUCTIONS)
    worker = Lanes()

    @mcp.tool()
    async def start_tasks(repo: str, tasks: list[str], ref: str = "", attempts: int = 1, check: str = "",
                          thinking: bool | str = True, timeout_s: int = LANE_TIMEOUT_S, role: str = "implement",
                          target: str = "", team: bool = False) -> str:
        """Start coding-agent lanes on Cascade-3; returns job ids at once.

        repo: an https git URL ("" for an empty repository; a sandbox_repo path for trials).
        ref: the branch or SHA to start from; push uncommitted work first with
        `git push origin HEAD:wip/<name>` and pass that branch. tasks: one short sentence each;
        the server adds standing rules. attempts: independent lanes per task (max 8). check: a
        shell command run after the agent finishes (e.g. `python -m pytest -q`); its exit code
        sets result to pass or fail. thinking: true, "medium" or "low" (up to 1024
        tokens in the first reply and after a failure, 512 in the others), "high" (no cap) or false.
        role: implement (default), test (changes only under test paths), or review, security,
        ideate (read-only tools; a report, no commit). timeout_s: seconds the agent may run once
        its lane starts (default 3600); an implement
        lane whose first try fails starts a second one within that time and returns the better of the two. target: a lane
        job id whose commit the lane reads (repo and ref then come from that lane), or a branch
        or SHA of repo to check out and read, diffed against ref when ref is given.
        team: true lets these lanes mail each other and share notes (mail_send, remember); use it
        when the tasks are parts of one job, not for independent attempts. A check also gates an
        implement lane: it may not stop while the check fails (up to 6 rounds).
        Collect results with wait_all.
        """
        if role not in ROLES:
            return json.dumps({"error": f"unknown role {role!r}; one of {sorted(ROLES)}"})
        tj = await jobs_dict.get.aio(target) if re.fullmatch(JOB_ID, target or "") else None
        tgt, problem = resolve_target(target, repo, ref, lambda _: tj)
        if problem:
            return json.dumps({"error": problem})
        now = time.time()
        base = {"repo": repo, "ref": ref, "thinking": thinking, "timeout_s": timeout_s, "check": check,
                "role": role, "started": now} | tgt
        jobs = [base | {"job_id": uuid.uuid4().hex[:12], "task": t}
                for t in tasks for _ in range(max(1, min(attempts, 8)))]
        if team:
            jobs = [j | {"team": jobs[0]["job_id"], "agent": "pi"} for j in jobs]  # only pi has the mail tools
        for j in jobs:
            await jobs_dict.put.aio(j["job_id"], queued_record(j))
        index = await jobs_dict.get.aio("__index__", default=[])
        await jobs_dict.put.aio("__index__", (index + [j["job_id"] for j in jobs])[-500:])
        call = await worker.run_batch.spawn.aio(jobs)
        for j in jobs:
            await jobs_dict.put.aio(f"call:{j['job_id']}", call.object_id)
        return json.dumps({"job_ids": [j["job_id"] for j in jobs]})

    @mcp.tool()
    async def ship_task(repo: str, task: str, ref: str = "", check: str = "", attempts: int = 2,
                        thinking: bool | str = True, timeout_s: int = LANE_TIMEOUT_S) -> str:
        """Hand off one whole task: a test lane writes acceptance tests, `attempts` implement lanes
        work until those tests (and check) pass, a review lane reads the smallest passing change and
        one fix lane answers a failing review. Returns one job id; wait_all on it gives the winning
        sha, the stages' job ids and one fetch command for the whole change.
        check: a shell command that must exit 0, e.g. one that runs a test you wrote, or loads the
        page with require("playwright"); it is the strongest gate there is."""
        spec = {"job_id": uuid.uuid4().hex[:12], "task": task, "repo": repo, "ref": ref, "check": check,
                "attempts": attempts, "thinking": thinking, "timeout_s": timeout_s, "role": "ship",
                "started": time.time()}
        await jobs_dict.put.aio(spec["job_id"], queued_record(spec))
        index = await jobs_dict.get.aio("__index__", default=[])
        await jobs_dict.put.aio("__index__", (index + [spec["job_id"]])[-500:])
        call = await worker.run_ship.spawn.aio(spec)
        await jobs_dict.put.aio(f"call:{spec['job_id']}", call.object_id)
        return json.dumps({"job_id": spec["job_id"]})

    @mcp.tool()
    async def wait_all(job_ids: list[str], wait_s: int = 50) -> str:
        """Wait up to wait_s seconds (max 55) for the jobs, then return one compact row per finished
        job (result, summary, stop_reason, tool_calls, sha, diffstat, files, fetch and log commands;
        a report for read-only roles; stderr_tail and last_tool_error when a lane looks wrong)
        and the ids still running."""
        end = time.time() + min(max(wait_s, 0), 55)
        for j in job_ids:
            await settle(j, await jobs_dict.get.aio(j), jobs_dict.get.aio, jobs_dict.put.aio, call_outcome)
        while True:
            jobs = {j: await jobs_dict.get.aio(j) for j in job_ids}
            pending = [j for j, v in jobs.items() if v and v["status"] in ("queued", "running")]
            if not pending or time.time() >= end:
                break
            await asyncio.sleep(2)
        out = {"done": [row(j, v, state["base_url"]) for j, v in jobs.items() if v and j not in pending],
               "running": pending, "unknown": [j for j, v in jobs.items() if v is None]}
        if pending and all(jobs[j]["status"] == "queued" for j in pending):
            out["note"] = ("queued: the GPU starts 3-4 minutes after an idle period, and at most "
                           f"{MAX_LANES} lanes run at once")
        return json.dumps(out)

    @mcp.tool()
    async def get_task(job_id: str, include_diff: bool = False) -> str:
        """Return one job in full: its row plus exit_code, stderr_tail, last_tool_error and the final
        message (or report); include_diff adds the patch (up to 20,000 characters)."""
        job = await jobs_dict.get.aio(job_id)
        if job is None:
            return json.dumps({"error": "unknown job_id"})
        return json.dumps(row(job_id, job, state["base_url"], include_diff, full=True))

    @mcp.tool()
    async def list_tasks(limit: int = 20) -> str:
        """List recent jobs, newest first."""
        index = await jobs_dict.get.aio("__index__", default=[])
        rows = []
        for j in reversed(index[-max(1, min(limit, 100)):]):
            v = await jobs_dict.get.aio(j)
            if v:
                rows.append({"job_id": j, "status": v["status"], "role": v.get("role", "implement"),
                             "task": v["task"][:80],
                             "age_s": round(time.time() - v["started"])})
        return json.dumps(rows)

    @mcp.tool()
    async def warm(hours: float = 0) -> str:
        """Start the GPU worker now, without waiting (it takes 3-4 minutes after an idle period).
        hours > 0 keeps it running for that many hours (the worker costs $2.88 an hour); 0 lets it
        stop after 15 idle minutes as usual."""
        cls = modal.Cls.from_name("pi-lanes", "Lanes")
        if hours > 0:
            await cls.update_autoscaler.aio(min_containers=1)
            await cool_down.spawn.aio(min(hours, 12))
        await worker.ping.spawn.aio()
        return json.dumps({"starting": True, "keep_warm_hours": min(hours, 12) if hours > 0 else 0})

    @mcp.tool()
    async def server_status(lines: int = 40, grep: str = "") -> str:
        """The GPU worker's uptime, running jobs and the tail of its vLLM log (throughput, KV cache
        use, errors); grep keeps only lines containing that text. Starts the GPU if it is off."""
        return json.dumps(await worker.status.remote.aio(lines, grep))

    @mcp.tool()
    async def sandbox_repo() -> str:
        """Create a bare repository with a small buggy project (calc.py, test_calc.py) for trials.
        Returns its path for start_tasks(repo=...)."""
        path = await asyncio.to_thread(make_sandbox)
        await bundle_vol.commit.aio()
        return json.dumps({"repo": path, "ref": "main"})

    inner = mcp.streamable_http_app(
        json_response=True, stateless_http=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))

    volume_lock = asyncio.Lock()

    async def send_simple(send, status, body, ctype=b"text/plain"):
        await send({"type": "http.response.start", "status": status, "headers": [(b"content-type", ctype)]})
        await send({"type": "http.response.body", "body": body})

    async def app_(scope, receive, send):
        if scope["type"] == "http":
            hdrs = dict(scope.get("headers") or [])
            host = hdrs.get(b"host", b"").decode()
            if host:
                state["base_url"] = f"https://{host}"
            path = scope.get("path", "")
            if path == "/health":
                return await send_simple(send, 200, b'{"front": "ok"}', b"application/json")
            auth = hdrs.get(b"authorization", b"").decode()
            qs = scope.get("query_string", b"").decode()
            key = dict(p.split("=", 1) for p in qs.split("&") if "=" in p).get("key", "")
            if not (pysecrets.compare_digest(auth, f"Bearer {token}") or pysecrets.compare_digest(key, token)):
                return await send_simple(send, 401, b"unauthorized")
            for prefix, kind, fmt, ctype in (("/bundle/", "bundle", f"{BUNDLES}/{{}}.bundle", b"application/octet-stream"),
                                             ("/log/", "log", f"{LOGS}/{{}}.jsonl", b"application/x-ndjson")):
                if not path.startswith(prefix):
                    continue
                job_id = path[len(prefix):]
                if not re.fullmatch(JOB_ID, job_id):
                    return await send_simple(send, 404, f"no such {kind}".encode())
                f = fmt.format(job_id)
                async with volume_lock:  # a reload takes files away from any request reading at that moment
                    if not await asyncio.to_thread(os.path.exists, f):
                        await bundle_vol.reload.aio()
                    if not await asyncio.to_thread(os.path.exists, f):
                        return await send_simple(send, 404, f"no such {kind}".encode())
                    data = await asyncio.to_thread(Path(f).read_bytes)
                return await send_simple(send, 200, data, ctype)
        await inner(scope, receive, send)

    return app_


@app.local_entrypoint()
def up(hours: float = 0.0):
    """Start the GPU worker and wait until it answers. With --hours N, keep it warm for N hours."""
    lanes = modal.Cls.from_name("pi-lanes", "Lanes")
    if hours > 0:
        lanes.update_autoscaler(min_containers=1)
        cool_down.spawn(hours)
        print(f"keeping one GPU container warm for {hours} h", flush=True)
    t0 = time.time()
    print("ready", lanes().ping.remote(), f"after {time.time() - t0:.0f} s", flush=True)
    print("mcp", f"{modal.Function.from_name('pi-lanes', 'front').get_web_url() or URL}/mcp")


@app.local_entrypoint()
def down():
    """Stop keeping a container warm; the server then scales to zero after 15 idle minutes."""
    modal.Cls.from_name("pi-lanes", "Lanes").update_autoscaler(min_containers=0)
    print("min_containers=0; the container stops after 15 idle minutes")


@app.function(image=modal.Image.debian_slim(python_version="3.12"), timeout=86400)
def cool_down(hours: float):
    """Sleeps, then lets the server scale to zero again (spawned by `up --hours`)."""
    time.sleep(hours * 3600)
    modal.Cls.from_name("pi-lanes", "Lanes").update_autoscaler(min_containers=0)
