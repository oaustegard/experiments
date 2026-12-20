"""pi-lanes: an MCP server that runs pi coding-agent sessions against Cascade-3 on one GPU.

One Modal container holds vLLM serving Nemotron-Labs Cascade-3-30B-A3B (bench.py measured the
same setup) and an MCP endpoint. Each task is one pi session in a fresh clone: pi reads,
edits and runs code with its read, bash, edit and write tools, and every concurrent task is
another lane on the same vLLM server, which batches them.

MCP tools:
  start_task(task, repo="", ref="", thinking=True)  -> {"job_id"}       returns at once
  get_task(job_id, wait_s=50)                       -> status, and when done: diff, final
                                                       message, turns, tool calls, tokens
  list_tasks()                                      -> recent jobs and their status

A task takes minutes, longer than many MCP clients wait on one call, so start_task returns a
job id and get_task long-polls. Requests need `Authorization: Bearer <token>` or `?key=<token>`
(the Modal secret `pi-lanes-auth`, variable PI_LANES_TOKEN). pi runs with an environment that
holds no token.

Deploy, from this directory, through claude-workspace's relay:
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . -- deploy lanes.py
"""
import os
import time

import modal

MP = "/weights/cascade3"
app = modal.App("pi-lanes")
weights = modal.Volume.from_name("cascade3-weights")
image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("git", "curl", "ca-certificates")
    .run_commands(
        "curl -fsSL https://deb.nodesource.com/setup_22.x | bash -",
        "apt-get install -y nodejs",
        "npm install -g --ignore-scripts @earendil-works/pi-coding-agent",
    )
    .pip_install("vllm>=0.34", "mcp>=2.2,<3", "aiohttp", "pytest")
    .env({"VLLM_USE_DEEP_GEMM": "0"})
)

PI_DIR = "/root/pi-agent"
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

SERVE = [
    "vllm", "serve", MP, "--served-model-name", "nemotron-cascade-3", "--host", "127.0.0.1", "--port", "8000",
    "--dtype", "bfloat16", "--quantization", "fp8", "--gpu-memory-utilization", "0.90",
    "--max-model-len", "131072", "--enable-prefix-caching", "--enable-mamba-shared-prefix-checkpoint",
    "--mamba-ssm-cache-dtype", "float32", "--max-num-batched-tokens", "16384", "--max-num-seqs", "64",
    "--trust-remote-code", "--enable-auto-tool-choice", "--tool-call-parser", "qwen3_coder",
    "--reasoning-parser", "nano_v3", "--reasoning-parser-plugin", f"{MP}/scripts/nano_v3_reasoning_parser.py",
    "--generation-config", "vllm",
]
MAX_DIFF = 200_000
EXCLUDES = "/root/lane-excludes"


def summarize_events(lines):
    """Turn pi's JSONL event stream into counts and the final assistant text."""
    import json

    turns, tools, final, usage = 0, {}, "", {"input": 0, "output": 0, "cacheRead": 0}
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


@app.cls(image=image, gpu="L40S", cpu=8, memory=65536, timeout=3600, volumes={"/weights": weights},
         secrets=[modal.Secret.from_name("pi-lanes-auth")], scaledown_window=900, max_containers=1)
@modal.concurrent(max_inputs=100)
class Lanes:
    @modal.enter()
    def start(self):
        import subprocess
        import urllib.request

        os.makedirs(PI_DIR, exist_ok=True)
        with open(f"{PI_DIR}/models.json", "w") as f:
            f.write(MODELS_JSON)
        with open(EXCLUDES, "w") as f:
            f.write("__pycache__/\n*.pyc\n.pytest_cache/\n.venv/\nnode_modules/\n*.egg-info/\n")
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
        print(f"vLLM ready in {self.ready_s} s", flush=True)

    async def run_job(self, job_id, task, repo, ref, thinking, timeout_s):
        import asyncio
        import shutil
        import tempfile

        job = self.jobs[job_id]
        work = tempfile.mkdtemp(prefix=f"lane-{job_id}-")
        env = {"PATH": os.environ["PATH"], "HOME": work, "PI_CODING_AGENT_DIR": PI_DIR, "LANG": "C.UTF-8"}

        async def sh(*cmd, cwd=work, timeout=600):
            p = await asyncio.create_subprocess_exec(*cmd, cwd=cwd, env=env, stdout=asyncio.subprocess.PIPE,
                                                     stderr=asyncio.subprocess.STDOUT)
            out, _ = await asyncio.wait_for(p.communicate(), timeout)
            return p.returncode, out.decode(errors="replace")

        try:
            if repo:
                args = ["git", "clone", "--depth", "1"] + (["--branch", ref] if ref else []) + [repo, "repo"]
                rc, out = await sh(*args)
                if rc:
                    raise RuntimeError(f"git clone failed: {out[-2000:]}")
                cwd = os.path.join(work, "repo")
            else:
                cwd = os.path.join(work, "repo")
                os.makedirs(cwd)
                await sh("git", "init", "-q", cwd=cwd)
            for k, v in (("user.email", "lane@pi-lanes"), ("user.name", "pi-lanes")):
                await sh("git", "config", k, v, cwd=cwd)
            # keep build and test artifacts out of the returned diff
            await sh("git", "config", "core.excludesFile", EXCLUDES, cwd=cwd)
            await sh("git", "add", "-A", cwd=cwd)
            await sh("git", "commit", "-q", "--allow-empty", "-m", "base", cwd=cwd)
            job["status"] = "running"
            cmd = ["pi", "--mode", "json", "--no-session", "--provider", "lane", "--model", "nemotron-cascade-3",
                   "--thinking", "medium" if thinking else "off", task]
            p = await asyncio.create_subprocess_exec(*cmd, cwd=cwd, env=env, stdout=asyncio.subprocess.PIPE,
                                                     stderr=asyncio.subprocess.PIPE)
            try:
                out, err = await asyncio.wait_for(p.communicate(), timeout_s)
                job["exit_code"] = p.returncode
            except asyncio.TimeoutError:
                p.kill()
                out, err = await p.communicate()
                job["exit_code"] = None
                job["timed_out"] = True
            job.update(summarize_events(out.decode(errors="replace").splitlines()))
            job["stderr_tail"] = err.decode(errors="replace")[-2000:]
            await sh("git", "add", "-A", cwd=cwd)
            _, diff = await sh("git", "diff", "--cached", "--stat", "--patch", cwd=cwd)
            job["diff"] = diff[:MAX_DIFF]
            job["diff_truncated"] = len(diff) > MAX_DIFF
            job["status"] = "done"
        except Exception as e:  # noqa: BLE001 -- the job reports its own failure
            job["status"] = "error"
            job["error"] = repr(e)
        finally:
            job["seconds"] = round(time.time() - job["started"], 1)
            shutil.rmtree(work, ignore_errors=True)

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

        @mcp.tool()
        async def start_task(task: str, repo: str = "", ref: str = "", thinking: bool = True,
                             timeout_s: int = 1200) -> str:
            """Start one pi coding-agent session on Cascade-3 and return its job id at once.

            task: what the agent should do, in plain words. repo: a public git URL to clone
            (empty for a fresh empty repository). ref: branch or tag to check out. thinking:
            let the model reason before acting. Poll get_task for the result: the diff of
            everything the agent changed, its final message, and turn, tool and token counts.
            """
            job_id = uuid.uuid4().hex[:12]
            self.jobs[job_id] = {"status": "queued", "task": task, "repo": repo, "ref": ref,
                                 "started": time.time()}
            asyncio.get_running_loop().create_task(self.run_job(job_id, task, repo, ref, thinking, timeout_s))
            return json.dumps({"job_id": job_id})

        @mcp.tool()
        async def get_task(job_id: str, wait_s: int = 50) -> str:
            """Return a job's status; if it is still running, wait up to wait_s seconds (max 55) first."""
            end = time.time() + min(max(wait_s, 0), 55)
            while time.time() < end and self.jobs.get(job_id, {}).get("status") in ("queued", "running"):
                await asyncio.sleep(1)
            job = self.jobs.get(job_id)
            if job is None:
                return json.dumps({"error": "unknown job_id"})
            out = {k: v for k, v in job.items() if k != "started"} | {"elapsed_s": round(time.time() - job["started"], 1)}
            return json.dumps(out)

        @mcp.tool()
        async def list_tasks() -> str:
            """List jobs on this server, newest first, with status and elapsed seconds."""
            rows = [{"job_id": k, "status": v["status"], "task": v["task"][:80],
                     "elapsed_s": round(time.time() - v["started"], 1)} for k, v in self.jobs.items()]
            return json.dumps(sorted(rows, key=lambda r: r["elapsed_s"]))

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
                if scope.get("path") == "/health":
                    body = f'{{"ready_s": {self.ready_s}, "jobs": {len(self.jobs)}}}'.encode()
                    await send({"type": "http.response.start", "status": 200,
                                "headers": [(b"content-type", b"application/json")]})
                    await send({"type": "http.response.body", "body": body})
                    return
                if not ok:
                    await send({"type": "http.response.start", "status": 401, "headers": []})
                    await send({"type": "http.response.body", "body": b"unauthorized"})
                    return
            await inner(scope, receive, send)

        return app_
