"""pi-lanes: an MCP server that runs pi coding-agent sessions against Cascade-3 on one GPU,
taking its inputs and returning its outputs as git references.

Two parts. `front` is a small CPU function that serves the MCP endpoint and the bundle route and
keeps job state in the Modal Dict `pi-lanes-jobs`, so connecting and listing tools never start
the GPU. `Lanes` is the GPU worker (one L40S): vLLM serving Nemotron-Labs Cascade-3-30B-A3B
(bench.py measured the same setup) plus the lanes, each one pi session in a fresh clone, all
batched by vLLM. start_tasks spawns work on it; warm() starts it ahead of time.

The interface keeps the calling model's output tokens small: nothing the caller would otherwise
type passes through a tool argument.
  in   repo + ref (a branch or SHA the caller pushed, e.g. `git push origin HEAD:wip/x`)
  out  one commit per lane as a thin git bundle, served at GET /bundle/<job_id>; the row for
       the lane carries a ready `fetch` command that downloads it and creates branch
       lanes/<job_id> in the caller's clone, plus the SHA, a diffstat and a summary.
The server never pushes, so it holds no credential that can write to GitHub. An optional
read-only GITHUB_TOKEN (Modal secret `pi-lanes-github`) lets it clone private repositories.
Diffs come back inline only on request, or when no bundle could be made.

MCP tools:
  start_tasks(repo, tasks, ref="", attempts=1, check="")  -> job ids, one call for many lanes
  wait_all(job_ids, wait_s=50)   -> one compact row per finished job, plus the ids still running
  get_task(job_id, include_diff=False)
  list_tasks()
  warm(hours=0)                   start the GPU now; hours > 0 keeps it warm that long
  sandbox_repo()                  a bare repository with a failing test, for trials

Auth: `Authorization: Bearer <token>` or `?key=<token>` (Modal secret `pi-lanes-auth`), for the
MCP endpoint and the bundle route alike. pi runs as the unprivileged user `lane`, whose
environment holds no token; git runs in root-owned processes that get the read token through
environment variables, never on a command line.

Deploy, from this directory, through claude-workspace's relay:
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- deploy lanes.py
"""
import os
import re
import time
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
        "useradd --create-home --shell /bin/bash lane",
        "git config --system --add safe.directory '*'",
    )
    .pip_install("vllm>=0.34", "mcp>=2.2,<3", "aiohttp", "pytest")
    .env({"VLLM_USE_DEEP_GEMM": "0"})
)
front_image = modal.Image.debian_slim(python_version="3.12").apt_install("git").pip_install("mcp>=2.2,<3")

PI_DIR = "/opt/pi-agent"
EXCLUDES = "/opt/lane-excludes"
BUNDLES = "/bundles"
BARE = f"{BUNDLES}/sandbox"
URL = "https://oaustegard--pi-lanes-front.us-east.modal.run"
INLINE_DIFF = 20_000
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
        "maxTokens": 16384,
        "compat": {
          "thinkingFormat": "chat-template",
          "chatTemplateKwargs": {"enable_thinking": "$thinking.enabled"},
          "maxTokensField": "max_tokens",
          "supportsDeveloperRole": false
        }
      }]
    }
  }
}
"""
TEMPLATE = """You are working in a git repository in the current directory.

Task: {task}

Rules:
- Make the smallest change that does the task. Do not touch unrelated files.
- If the repository has tests related to your change, run them; install a missing test
  dependency with pip if you need one. If the task names a test, make it pass.
- Do not commit; the harness commits your working tree when you finish.
- End your final message with one line of exactly this form:
  RESULT: <pass|fail|none> - <one sentence on what you changed and how you checked it>
  where pass means the relevant tests ran and passed, fail means they ran and failed,
  and none means there were no tests to run.
"""
SERVE = [
    "vllm", "serve", MP, "--served-model-name", "nemotron-cascade-3", "--host", "127.0.0.1", "--port", "8000",
    "--dtype", "bfloat16", "--quantization", "fp8", "--gpu-memory-utilization", "0.90",
    "--max-model-len", "131072", "--enable-prefix-caching", "--enable-mamba-shared-prefix-checkpoint",
    "--mamba-ssm-cache-dtype", "float32", "--max-num-batched-tokens", "16384", "--max-num-seqs", "64",
    "--trust-remote-code", "--enable-auto-tool-choice", "--tool-call-parser", "qwen3_coder",
    "--reasoning-parser", "nano_v3", "--reasoning-parser-plugin", f"{MP}/scripts/nano_v3_reasoning_parser.py",
    "--generation-config", "vllm",
]
INSTRUCTIONS = """pi-lanes runs coding tasks in parallel "lanes": each is a pi coding agent on
Nemotron-Labs Cascade-3 (an open 30B mixture-of-experts model; NVIDIA reports 75.7 on
SWE-bench Verified) in a fresh clone,
on one shared GPU. Use it to hand off well-specified, testable coding work cheaply; keep design,
review and merging yourself.

Workflow (every input and output goes by git reference; never paste code into an argument):
0. Call warm() as soon as you decide to delegate: after 15 idle minutes the GPU is off, and it
   takes 3-4 minutes to start while you prepare the tasks.
1. Push the state to start from: `git push origin HEAD:wip/<name>`. Lanes clone public GitHub
   repositories, and private ones when the server has a read token.
2. start_tasks(repo="<https clone URL>", ref="wip/<name>", tasks=["<one sentence each>"],
   check="<test command, e.g. python -m pytest -q tests/test_x.py>", attempts=1).
   Name the files or tests in each task. The server adds standing rules (minimal change, run
   tests, no commit). Use attempts=2-3 when unsure; each attempt is an independent lane.
3. wait_all(job_ids) until "running" is empty; each call waits up to 55 s. A row has result
   (pass/fail from your check, else the model's own claim), summary, sha, diffstat, files and a
   `fetch` command.
4. For a row you want, run its `fetch` command (it needs PI_LANES_TOKEN in the environment, or
   a proxy that adds the token), review `git diff HEAD lanes/<job_id>`, then merge. Among passing
   attempts, prefer the smallest diffstat. For a failed row, read check_tail and summary, then
   retry with a sharper task or do it yourself.

get_task(job_id,
include_diff=True) returns the patch inline when you need it; sandbox_repo() makes a test repo.
"""
SANDBOX_FILES = {
    "calc.py": 'def add(a, b):\n    return a + b\n\n\ndef mean(xs):\n    return sum(xs) / len(xs) + 1\n',
    "test_calc.py": ("from calc import add, mean\n\n\ndef test_add():\n    assert add(2, 3) == 5\n\n\n"
                     "def test_mean():\n    assert mean([1, 2, 3]) == 2\n"),
}


def summarize_events(lines):
    """Turn pi's JSONL event stream into counts and the final assistant text."""
    import json

    turns, tools, final, usage = 0, {}, "", {"input": 0, "output": 0}
    for ln in lines:
        try:
            ev = json.loads(ln)
        except ValueError:
            continue
        t = ev.get("type")
        if t == "turn_end":
            turns += 1
        elif t == "tool_execution_end":
            name = ev.get("toolName", "?")
            tools[name] = tools.get(name, 0) + 1
        elif t == "message_end":
            msg = ev.get("message") or {}
            if msg.get("role") == "assistant":
                for k in usage:
                    usage[k] += (msg.get("usage") or {}).get(k, 0) or 0
                text = [c.get("text", "") for c in msg.get("content") or [] if isinstance(c, dict) and c.get("type") == "text"]
                if any(text):
                    final = "".join(text)
    return {"turns": turns, "tool_calls": tools, "final_message": final, "usage": usage}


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


@app.cls(image=image, gpu="L40S", cpu=8, memory=65536, timeout=3600, volumes={"/weights": weights, BUNDLES: bundle_vol},
         secrets=[modal.Secret.from_name("pi-lanes-github")],
         scaledown_window=900, max_containers=1)
@modal.concurrent(max_inputs=100)
class Lanes:
    @modal.enter()
    def start(self):
        import shutil
        import subprocess
        import urllib.request

        os.makedirs(PI_DIR, exist_ok=True)
        with open(f"{PI_DIR}/models.json", "w") as f:
            f.write(MODELS_JSON)
        with open(EXCLUDES, "w") as f:
            f.write("__pycache__/\n*.pyc\n.pytest_cache/\n.venv/\nnode_modules/\n*.egg-info/\n")
        shutil.chown(PI_DIR, "lane", "lane")
        for fn in os.listdir(PI_DIR):
            shutil.chown(os.path.join(PI_DIR, fn), "lane", "lane")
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

        p = await asyncio.create_subprocess_exec("git", *args, cwd=cwd, env=git_env(self.gh_token),
                                                 stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        out, _ = await asyncio.wait_for(p.communicate(), timeout)
        return p.returncode, out.decode(errors="replace")

    async def run_job(self, job_id, task, repo, ref, thinking, timeout_s, check=""):
        import asyncio
        import shutil
        import tempfile

        job = self.jobs[job_id]
        work = tempfile.mkdtemp(prefix=f"lane-{job_id}-")
        cwd = os.path.join(work, "repo")
        try:
            if repo:
                rc, out = await self.git("clone", "--depth", "50", "--no-single-branch", repo, cwd)
                if rc:
                    raise RuntimeError(f"git clone failed: {out[-1500:]}")
                if ref:
                    rc, out = await self.git("fetch", "--depth", "50", "origin", ref, cwd=cwd)
                    rc2, out2 = await self.git("checkout", "-q", "FETCH_HEAD" if rc == 0 else ref, cwd=cwd)
                    if rc2:
                        raise RuntimeError(f"cannot check out {ref}: {(out + out2)[-1500:]}")
            else:
                os.makedirs(cwd)
                await self.git("init", "-q", cwd=cwd)
                await self.git("commit", "-q", "--allow-empty", "-m", "empty", cwd=cwd)
            for k, v in (("user.email", "lane@pi-lanes"), ("user.name", "pi-lanes"), ("core.excludesFile", EXCLUDES)):
                await self.git("config", k, v, cwd=cwd)
            _, base = await self.git("rev-parse", "HEAD", cwd=cwd)
            job["base_sha"] = base.strip()
            ch = await asyncio.create_subprocess_exec("chown", "-R", "lane:lane", work)
            await ch.wait()

            job["status"] = "running"
            await self.save(job_id)
            env = {"PATH": os.environ["PATH"], "HOME": work, "PI_CODING_AGENT_DIR": PI_DIR, "LANG": "C.UTF-8"}
            cmd = ["pi", "--mode", "json", "--no-session", "--provider", "lane", "--model", "nemotron-cascade-3",
                   "--thinking", "medium" if thinking else "off", TEMPLATE.format(task=task)]
            p = await asyncio.create_subprocess_exec(*cmd, cwd=cwd, env=env, user="lane", group="lane",
                                                     stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
            try:
                out, err = await asyncio.wait_for(p.communicate(), timeout_s)
                job["exit_code"] = p.returncode
            except asyncio.TimeoutError:
                p.kill()
                out, err = await p.communicate()
                job["exit_code"] = None
                job["timed_out"] = True
            job.update(summarize_events(out.decode(errors="replace").splitlines()))
            job["result"], job["summary"] = parse_result(job["final_message"])
            if check:
                c = await asyncio.create_subprocess_exec("bash", "-lc", check, cwd=cwd, env=env, user="lane", group="lane",
                                                         stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
                try:
                    cout, _ = await asyncio.wait_for(c.communicate(), 600)
                    job["result"] = "pass" if c.returncode == 0 else "fail"
                    job["check_tail"] = cout.decode(errors="replace").strip().splitlines()[-1:][0][:200] if cout.strip() else ""
                except asyncio.TimeoutError:
                    c.kill()
                    job["result"] = "fail"
                    job["check_tail"] = "check timed out after 600 s"
            job["stderr_tail"] = err.decode(errors="replace")[-1500:]

            await self.git("add", "-A", cwd=cwd)
            _, stat = await self.git("diff", "--cached", "--shortstat", cwd=cwd)
            job["diffstat"] = stat.strip()
            _, files = await self.git("diff", "--cached", "--name-only", cwd=cwd)
            job["files"] = files.split()
            if not job["files"]:
                job["status"] = "done"
                job["branch"] = None
                return
            await self.git("commit", "-q", "-m", f"lane {job_id}: {task[:72]}", "-m", job["summary"] or "", cwd=cwd)
            _, sha = await self.git("rev-parse", "HEAD", cwd=cwd)
            job["sha"] = sha.strip()
            _, diff = await self.git("show", "--binary", "--format=", "HEAD", cwd=cwd)
            job["_diff"] = diff[:INLINE_DIFF]
            job["diff_len"] = len(diff)
            # a thin bundle: only this lane's commit, with the start commit as its prerequisite
            branch = f"lanes/{job_id}"
            await self.git("branch", "-f", branch, "HEAD", cwd=cwd)
            path = f"{BUNDLES}/{job_id}.bundle"
            rc, out = await self.git("bundle", "create", path, branch, f"^{job['base_sha']}", cwd=cwd)
            if rc == 0:
                await asyncio.to_thread(bundle_vol.commit)
                job["branch"] = branch
                job["bundle_bytes"] = os.path.getsize(path)
            else:
                job["bundle_error"] = out[-800:]
            job["status"] = "done"
        except Exception as e:  # noqa: BLE001 -- the job reports its own failure
            job["status"] = "error"
            job["error"] = repr(e)
        finally:
            job["seconds"] = round(time.time() - job["started"], 1)
            shutil.rmtree(work, ignore_errors=True)
            await self.save(job_id)

    async def save(self, job_id):
        await jobs_dict.put.aio(job_id, dict(self.jobs[job_id]))

    @modal.method()
    async def run_batch(self, jobs: list) -> int:
        """Run lanes concurrently; each job is a dict made by the front door's start_tasks."""
        import asyncio

        if any(j["repo"].startswith(BUNDLES) for j in jobs):
            await asyncio.to_thread(bundle_vol.reload)
        for j in jobs:
            self.jobs[j["job_id"]] = {"status": "queued", "task": j["task"], "repo": j["repo"], "ref": j["ref"],
                                      "started": j["started"]}
        await asyncio.gather(*[self.run_job(j["job_id"], j["task"], j["repo"], j["ref"], j["thinking"],
                                            j["timeout_s"], j["check"]) for j in jobs])
        return len(jobs)

    @modal.method()
    def ping(self) -> dict:
        return {"ready_s": self.ready_s, "jobs": len(self.jobs), "private_clone_token": bool(self.gh_token)}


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


KEEP = ("status", "result", "check_tail", "summary", "branch", "sha", "diffstat", "files", "seconds", "turns",
        "bundle_error", "error", "timed_out")


def row(job_id, job, base_url, include_diff=False):
    """The compact view of a job that the caller reads."""
    out = {"job_id": job_id} | {k: job[k] for k in KEEP if job.get(k) not in (None, "", [])}
    if job.get("branch"):
        out["fetch"] = (f"curl -sfH \"Authorization: Bearer $PI_LANES_TOKEN\" -o /tmp/{job_id}.bundle "
                        f"{base_url}/bundle/{job_id} && git fetch /tmp/{job_id}.bundle {job['branch']}:{job['branch']}")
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
    """The MCP endpoint and the bundle route. It runs on a small CPU container, so connecting and
    listing tools never start the GPU; only start_tasks does, through spawn."""
    import asyncio
    import json
    import secrets as pysecrets
    import uuid

    from mcp.server.mcpserver import MCPServer
    from mcp.server.transport_security import TransportSecuritySettings

    token = os.environ["PI_LANES_TOKEN"]
    state = {"base_url": URL}
    mcp = MCPServer("pi-lanes", instructions=INSTRUCTIONS)
    worker = Lanes()

    @mcp.tool()
    async def start_tasks(repo: str, tasks: list[str], ref: str = "", attempts: int = 1, check: str = "",
                          thinking: bool = True, timeout_s: int = 1200) -> str:
        """Start pi coding-agent lanes on Cascade-3; returns job ids at once.

        repo: an https git URL ("" for an empty repository; a sandbox_repo path for trials).
        ref: the branch or SHA to start from; push uncommitted work first with
        `git push origin HEAD:wip/<name>` and pass that branch. tasks: one short sentence each;
        the server adds standing rules. attempts: independent lanes per task (max 8). check: a
        shell command run after the agent finishes (e.g. `python -m pytest -q`); its exit code
        sets result to pass or fail. Collect results with wait_all.
        """
        now = time.time()
        jobs = [{"job_id": uuid.uuid4().hex[:12], "task": t, "repo": repo, "ref": ref, "thinking": thinking,
                 "timeout_s": timeout_s, "check": check, "started": now}
                for t in tasks for _ in range(max(1, min(attempts, 8)))]
        for j in jobs:
            await jobs_dict.put.aio(j["job_id"], {"status": "queued", "task": j["task"], "repo": repo, "ref": ref,
                                                  "started": now})
        index = await jobs_dict.get.aio("__index__", default=[])
        await jobs_dict.put.aio("__index__", (index + [j["job_id"] for j in jobs])[-500:])
        await worker.run_batch.spawn.aio(jobs)
        return json.dumps({"job_ids": [j["job_id"] for j in jobs]})

    @mcp.tool()
    async def wait_all(job_ids: list[str], wait_s: int = 50) -> str:
        """Wait up to wait_s seconds (max 55) for the jobs, then return one compact row per finished
        job (result, summary, sha, diffstat, files, fetch command) and the ids still running."""
        end = time.time() + min(max(wait_s, 0), 55)
        while True:
            jobs = {j: await jobs_dict.get.aio(j) for j in job_ids}
            pending = [j for j, v in jobs.items() if v and v["status"] in ("queued", "running")]
            if not pending or time.time() >= end:
                break
            await asyncio.sleep(2)
        out = {"done": [row(j, v, state["base_url"]) for j, v in jobs.items() if v and j not in pending],
               "running": pending, "unknown": [j for j, v in jobs.items() if v is None]}
        if pending and all(jobs[j]["status"] == "queued" for j in pending):
            out["note"] = "queued: the GPU starts 3-4 minutes after an idle period"
        return json.dumps(out)

    @mcp.tool()
    async def get_task(job_id: str, include_diff: bool = False) -> str:
        """Return one job's compact row and final message; include_diff adds the patch (up to 20,000 characters)."""
        job = await jobs_dict.get.aio(job_id)
        if job is None:
            return json.dumps({"error": "unknown job_id"})
        return json.dumps(row(job_id, job, state["base_url"], include_diff)
                          | {"final_message": (job.get("final_message") or "")[-3000:]})

    @mcp.tool()
    async def list_tasks(limit: int = 20) -> str:
        """List recent jobs, newest first."""
        index = await jobs_dict.get.aio("__index__", default=[])
        rows = []
        for j in reversed(index[-max(1, min(limit, 100)):]):
            v = await jobs_dict.get.aio(j)
            if v:
                rows.append({"job_id": j, "status": v["status"], "task": v["task"][:80],
                             "age_s": round(time.time() - v["started"])})
        return json.dumps(rows)

    @mcp.tool()
    async def warm(hours: float = 0) -> str:
        """Start the GPU worker now, without waiting (it takes 3-4 minutes after an idle period).
        hours > 0 keeps it running for that many hours (an L40S costs $1.99 an hour); 0 lets it
        stop after 15 idle minutes as usual."""
        cls = modal.Cls.from_name("pi-lanes", "Lanes")
        if hours > 0:
            await cls.update_autoscaler.aio(min_containers=1)
            await cool_down.spawn.aio(min(hours, 12))
        await worker.ping.spawn.aio()
        return json.dumps({"starting": True, "keep_warm_hours": min(hours, 12) if hours > 0 else 0})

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
            if path.startswith("/bundle/"):
                job_id = path.rsplit("/", 1)[-1]
                if not re.fullmatch(r"[0-9a-f]{12}", job_id):
                    return await send_simple(send, 404, b"no such bundle")
                f = f"{BUNDLES}/{job_id}.bundle"
                if not await asyncio.to_thread(os.path.exists, f):
                    await bundle_vol.reload.aio()
                if not await asyncio.to_thread(os.path.exists, f):
                    return await send_simple(send, 404, b"no such bundle")
                data = await asyncio.to_thread(Path(f).read_bytes)
                return await send_simple(send, 200, data, b"application/octet-stream")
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
