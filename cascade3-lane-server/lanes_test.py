"""End-to-end test of the deployed pi-lanes MCP server, run as a Modal client function.

  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- \
      run lanes_test.py::main --url https://<workspace>--pi-lanes-lanes-web.modal.run --lanes 8

Starts one task per lane at once through the MCP tools, long-polls them, and writes
results/lanes_test.json: per task the status, seconds, turns, tool calls, tokens, the final
message and the diff.
"""
import json
import os

import modal

app = modal.App("pi-lanes-test")
image = modal.Image.debian_slim(python_version="3.12").pip_install("aiohttp")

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
