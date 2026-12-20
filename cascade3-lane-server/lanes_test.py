"""End-to-end test of the deployed pi-lanes MCP server, run as a Modal client function.

  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- \
      run lanes_test.py::main --url https://<workspace>--pi-lanes-lanes-web.modal.run --lanes 8

Starts one task per lane at once through the MCP tools, long-polls them, and writes
results/lanes_test.json: per task the status, seconds, turns, tool calls, tokens, the final
message and the diff.
"""
import json
import os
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
