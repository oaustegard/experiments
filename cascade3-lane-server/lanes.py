"""pi-lanes: an MCP server that runs pi coding-agent sessions against Cascade-3 on one GPU,
taking its inputs and returning its outputs as git references.

One Modal container holds vLLM serving Nemotron-Labs Cascade-3-30B-A3B (bench.py measured the
same setup) and an MCP endpoint. Each task is one pi session in a fresh clone; concurrent tasks
are lanes that vLLM batches on the same GPU.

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
  sandbox_repo()                  a local bare repository with a failing test, for trials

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

PI_DIR = "/opt/pi-agent"
EXCLUDES = "/opt/lane-excludes"
BARE = "/tmp/lanes-bare"
BUNDLES = "/bundles"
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
         secrets=[modal.Secret.from_name("pi-lanes-auth"), modal.Secret.from_name("pi-lanes-github")],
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
            job["_diff"] = diff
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

    def row(self, job_id, include_diff=False):
        """The compact view of a job that the caller reads."""
        job = self.jobs[job_id]
        keep = ("status", "result", "check_tail", "summary", "branch", "sha", "diffstat", "files", "seconds",
                "turns", "bundle_error", "error", "timed_out")
        out = {"job_id": job_id} | {k: job[k] for k in keep if job.get(k) not in (None, "", [])}
        if job.get("branch"):
            out["fetch"] = (f"curl -sfH \"Authorization: Bearer $PI_LANES_TOKEN\" -o /tmp/{job_id}.bundle "
                            f"{self.base_url}/bundle/{job_id} && git fetch /tmp/{job_id}.bundle {job['branch']}:{job['branch']}")
        d = job.get("_diff", "")
        if d and (include_diff or not job.get("branch")):
            out["diff"] = d[:INLINE_DIFF]
            if len(d) > INLINE_DIFF:
                out["diff_truncated_from"] = len(d)
        return out

    @modal.asgi_app()
    def web(self):
        import asyncio
        import json
        import secrets as pysecrets
        import uuid

        from mcp.server.mcpserver import MCPServer
        from mcp.server.transport_security import TransportSecuritySettings

        token = os.environ["PI_LANES_TOKEN"]
        mcp = MCPServer("pi-lanes")

        def launch(task, repo, ref, thinking, timeout_s, check):
            job_id = uuid.uuid4().hex[:12]
            self.jobs[job_id] = {"status": "queued", "task": task, "repo": repo, "ref": ref, "started": time.time()}
            asyncio.get_running_loop().create_task(self.run_job(job_id, task, repo, ref, thinking, timeout_s, check))
            return job_id

        @mcp.tool()
        async def start_tasks(repo: str, tasks: list[str], ref: str = "", attempts: int = 1, check: str = "",
                              thinking: bool = True, timeout_s: int = 1200) -> str:
            """Start pi coding-agent lanes on Cascade-3; returns job ids at once.

            repo: a git URL (github.com, or a sandbox_repo path); "" for an empty repository.
            ref: the branch or SHA to start from; push uncommitted work first with
            `git push origin HEAD:wip/<name>` and pass that branch. tasks: one short sentence
            each; the server adds the standing instructions. attempts: independent lanes per
            task. check: a shell command run after the agent finishes (e.g. `pytest -q`); its exit
            code sets result to pass or fail. Each result is one commit; collect rows with wait_all and run a
            row's `fetch` command to get it as branch lanes/<job_id>.
            """
            ids = [launch(t, repo, ref, thinking, timeout_s, check) for t in tasks for _ in range(max(1, min(attempts, 8)))]
            return json.dumps({"job_ids": ids})

        @mcp.tool()
        async def wait_all(job_ids: list[str], wait_s: int = 50) -> str:
            """Wait up to wait_s seconds (max 55) for the jobs, then return one compact row per
            finished job (result, summary, sha, diffstat, files, fetch command) and the ids still running."""
            end = time.time() + min(max(wait_s, 0), 55)
            pending = lambda: [j for j in job_ids if self.jobs.get(j, {}).get("status") in ("queued", "running")]
            while time.time() < end and pending():
                await asyncio.sleep(1)
            done = [self.row(j) for j in job_ids if j in self.jobs and j not in pending()]
            unknown = [j for j in job_ids if j not in self.jobs]
            return json.dumps({"done": done, "running": pending(), "unknown": unknown})

        @mcp.tool()
        async def get_task(job_id: str, include_diff: bool = False) -> str:
            """Return one job's compact row; include_diff adds the patch (up to 20,000 characters)."""
            if job_id not in self.jobs:
                return json.dumps({"error": "unknown job_id"})
            return json.dumps(self.row(job_id, include_diff) | {"final_message": self.jobs[job_id].get("final_message", "")[-3000:]})

        @mcp.tool()
        async def list_tasks() -> str:
            """List jobs on this server, newest first."""
            rows = [{"job_id": k, "status": v["status"], "task": v["task"][:80], "age_s": round(time.time() - v["started"])}
                    for k, v in self.jobs.items()]
            return json.dumps(sorted(rows, key=lambda r: r["age_s"]))

        @mcp.tool()
        async def sandbox_repo() -> str:
            """Create a local bare repository with a small buggy project (calc.py, test_calc.py), to test
            the lanes without GitHub. Returns its path for start_tasks(repo=...)."""
            return json.dumps({"repo": await asyncio.to_thread(make_sandbox), "ref": "main"})

        inner = mcp.streamable_http_app(
            json_response=True, stateless_http=True,
            transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False))

        async def app_(scope, receive, send):
            if scope["type"] == "http":
                hdrs = dict(scope.get("headers") or [])
                auth = hdrs.get(b"authorization", b"").decode()
                qs = scope.get("query_string", b"").decode()
                key = dict(p.split("=", 1) for p in qs.split("&") if "=" in p).get("key", "")
                ok = pysecrets.compare_digest(auth, f"Bearer {token}") or pysecrets.compare_digest(key, token)
                host = hdrs.get(b"host", b"").decode()
                if host and not self.base_url:
                    self.base_url = f"https://{host}"
                if scope.get("path") == "/health":
                    body = json.dumps({"ready_s": self.ready_s, "jobs": len(self.jobs),
                                       "private_clone_token": bool(self.gh_token)}).encode()
                    await send({"type": "http.response.start", "status": 200,
                                "headers": [(b"content-type", b"application/json")]})
                    await send({"type": "http.response.body", "body": body})
                    return
                if not ok:
                    await send({"type": "http.response.start", "status": 401, "headers": []})
                    await send({"type": "http.response.body", "body": b"unauthorized"})
                    return
                path = scope.get("path", "")
                if path.startswith("/bundle/"):
                    job_id = path.rsplit("/", 1)[-1]
                    f = f"{BUNDLES}/{job_id}.bundle"
                    if not re.fullmatch(r"[0-9a-f]{12}", job_id) or not await asyncio.to_thread(os.path.exists, f):
                        await asyncio.to_thread(bundle_vol.reload)
                    if not re.fullmatch(r"[0-9a-f]{12}", job_id) or not await asyncio.to_thread(os.path.exists, f):
                        await send({"type": "http.response.start", "status": 404, "headers": []})
                        await send({"type": "http.response.body", "body": b"no such bundle"})
                        return
                    data = await asyncio.to_thread(Path(f).read_bytes)
                    await send({"type": "http.response.start", "status": 200,
                                "headers": [(b"content-type", b"application/octet-stream")]})
                    await send({"type": "http.response.body", "body": data})
                    return
            await inner(scope, receive, send)

        return app_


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

