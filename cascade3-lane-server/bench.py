"""Gate for the Cascade-3 lane server: serve Nemotron-Labs Cascade-3 with vLLM on one GPU and
measure what an all-day multi-lane agent endpoint depends on.

  1. cold start: container start to /health ready, and the vLLM log's phase times
  2. decode: aggregate and per-lane tok/s at 1, 8, 16 and 32 concurrent requests
  3. agent turns: N sessions, each a distinct ~16K-token code prompt; turn 1 is a cold
     prefill, turn 2 appends a tool result to the same conversation. Time to first token
     for both turns and the prefix-cache hit rate from vLLM's /metrics.
  4. one tool call in the OpenAI format, through the model card's qwen3_coder parser

Serving flags follow the model card's vLLM recipe (prefix caching, fp32 Mamba state, nano_v3 reasoning parser). vLLM 0.35 dropped the card's --mamba-cache-mode align; its
replacement here is --enable-mamba-shared-prefix-checkpoint. Two changes fit a 48 GB L40S: weights
are quantized to FP8 when loaded, and the context is capped at 131,072 tokens.

Run, from this directory, through claude-workspace's relay:
  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- run bench.py::main
"""
import json
import os
import time
from pathlib import Path

import modal

MP = "/weights/cascade3"
APP = "cascade3-lane-server"
app = modal.App(APP)
weights = modal.Volume.from_name("cascade3-weights")
out_vol = modal.Volume.from_name("cascade3-lane-server-out", create_if_missing=True)
image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("vllm>=0.34", "huggingface_hub>=0.34", "aiohttp", "hf_xet")
    .env({"VLLM_USE_DEEP_GEMM": "0"})
    .add_local_dir("prompts", "/root/prompts")
)


def serve_cmd(quant):
    cmd = [
        "vllm", "serve", MP, "--served-model-name", "nemotron-cascade-3", "--host", "127.0.0.1",
        "--port", "8000", "--dtype", "bfloat16", "--gpu-memory-utilization", "0.90",
        "--max-model-len", "131072", "--enable-prefix-caching", "--enable-mamba-shared-prefix-checkpoint",
        "--mamba-ssm-cache-dtype", "float32", "--max-num-batched-tokens", "16384",
        "--max-num-seqs", "64", "--trust-remote-code", "--enable-auto-tool-choice",
        "--tool-call-parser", "qwen3_coder", "--reasoning-parser", "nano_v3",
        "--reasoning-parser-plugin", f"{MP}/scripts/nano_v3_reasoning_parser.py",
        "--generation-config", "vllm",
    ]
    if quant:
        cmd += ["--quantization", quant]
    return cmd


@app.function(image=image, cpu=4, memory=16384, timeout=1200, volumes={"/weights": weights})
def fetch_parser():
    from huggingface_hub import hf_hub_download

    p = f"{MP}/scripts/nano_v3_reasoning_parser.py"
    if not os.path.exists(p):
        hf_hub_download("nvidia/Nemotron-Labs-Cascade-3-30B-A3B", "scripts/nano_v3_reasoning_parser.py", local_dir=MP)
        weights.commit()
    return os.path.exists(p)


async def chat(session, messages, max_tokens, ignore_eos=False, tools=None, think=False):
    """Stream one chat completion; return (ttft_s, total_s, completion_tokens, prompt_tokens,
    cached_tokens, text, tool_calls)."""
    body = {"model": "nemotron-cascade-3", "messages": messages, "max_tokens": max_tokens,
            "stream": True, "stream_options": {"include_usage": True}, "temperature": 1.0, "top_p": 0.95,
            "chat_template_kwargs": {"enable_thinking": think}}
    if ignore_eos:
        body["ignore_eos"] = True
    if tools:
        body["tools"] = tools
    t0 = time.time()
    ttft, usage, text, calls = None, {}, [], {}
    async with session.post("http://127.0.0.1:8000/v1/chat/completions", json=body) as r:
        async for raw in r.content:
            line = raw.decode().strip()
            if not line.startswith("data: ") or line == "data: [DONE]":
                continue
            ev = json.loads(line[6:])
            if ev.get("usage"):
                usage = ev["usage"]
            for ch in ev.get("choices", []):
                d = ch.get("delta", {})
                if ttft is None and (d.get("content") or d.get("reasoning_content") or d.get("tool_calls")):
                    ttft = time.time() - t0
                if d.get("content"):
                    text.append(d["content"])
                for tc in d.get("tool_calls") or []:
                    c = calls.setdefault(tc.get("index", 0), {"name": "", "arguments": ""})
                    fn = tc.get("function") or {}
                    c["name"] += fn.get("name") or ""
                    c["arguments"] += fn.get("arguments") or ""
    total = time.time() - t0
    det = usage.get("prompt_tokens_details") or {}
    return (ttft, total, usage.get("completion_tokens", 0), usage.get("prompt_tokens", 0),
            det.get("cached_tokens"), "".join(text), list(calls.values()))


async def metric(session, names):
    async with session.get("http://127.0.0.1:8000/metrics") as r:
        txt = await r.text()
    out = {}
    for line in txt.splitlines():
        for n in names:
            if line.startswith(n) and not line.startswith("#"):
                out[n] = out.get(n, 0.0) + float(line.rsplit(" ", 1)[1])
    return out


@app.function(image=image, gpu="L40S", cpu=8, memory=65536, timeout=2400,
              volumes={"/weights": weights, "/out": out_vol})
def bench(quant: str = "fp8"):
    import asyncio
    import subprocess

    import aiohttp

    T0 = time.time()
    res = {"gpu": "L40S", "quant": quant, "phases": {}}
    log = open("/tmp/vllm.log", "w")  # noqa: SIM115 -- open for the server process lifetime
    proc = subprocess.Popen(serve_cmd(quant), stdout=log, stderr=subprocess.STDOUT)

    async def wait_ready():
        async with aiohttp.ClientSession() as s:
            while time.time() - T0 < 1500:
                if proc.poll() is not None:
                    return False
                try:
                    async with s.get("http://127.0.0.1:8000/health") as r:
                        if r.status == 200:
                            return True
                except aiohttp.ClientError:
                    pass
                await asyncio.sleep(2)
        return False

    ready = asyncio.run(wait_ready())
    res["ready_s"] = round(time.time() - T0, 1)
    log.flush()
    vlog = Path("/tmp/vllm.log").read_text()
    res["vllm_log_tail"] = vlog[-6000:]
    print("ready" if ready else "NOT READY", res["ready_s"], flush=True)
    if not ready:
        proc.kill()
        return res

    prompts = json.loads(Path("/root/prompts/sessions.json").read_text())  # list of {"system","code","tool_result"}

    async def run_all():
        conn = aiohttp.TCPConnector(limit=128)
        async with aiohttp.ClientSession(connector=conn, timeout=aiohttp.ClientTimeout(total=1800)) as s:
            short = [{"role": "user", "content": "Explain in detail how a hash map handles collisions."}]
            await chat(s, short, 16)  # warm up
            dec = {}
            for n in (1, 8, 16, 32):
                t = time.time()
                rs = await asyncio.gather(*[chat(s, short, 256, ignore_eos=True) for _ in range(n)])
                wall = time.time() - t
                per = [r[2] / (r[1] - r[0]) for r in rs if r[0] is not None and r[1] > r[0]]
                dec[n] = {"aggregate_tok_s": round(sum(r[2] for r in rs) / wall, 1),
                          "per_lane_mean_tok_s": round(sum(per) / len(per), 1), "wall_s": round(wall, 2)}
                print("decode", n, dec[n], flush=True)
            res["decode"] = dec

            agent = {}
            names = ["vllm:prefix_cache_queries_total", "vllm:prefix_cache_hits_total"]
            for n in (1, 8, 16):
                ses = prompts[:n]
                m0 = await metric(s, names)
                msgs = [[{"role": "system", "content": p["system"]}, {"role": "user", "content": p["code"]}] for p in ses]
                t = time.time()
                r1 = await asyncio.gather(*[chat(s, m, 128) for m in msgs])
                w1 = time.time() - t
                m1 = await metric(s, names)
                for m, p, r in zip(msgs, ses, r1):
                    m += [{"role": "assistant", "content": r[5] or "Let me look at the tests."},
                          {"role": "user", "content": p["tool_result"]}]
                t = time.time()
                r2 = await asyncio.gather(*[chat(s, m, 128) for m in msgs])
                w2 = time.time() - t
                m2 = await metric(s, names)
                q1 = m1.get(names[0], 0) - m0.get(names[0], 0)
                h1 = m1.get(names[1], 0) - m0.get(names[1], 0)
                q2 = m2.get(names[0], 0) - m1.get(names[0], 0)
                h2 = m2.get(names[1], 0) - m1.get(names[1], 0)
                ttft = lambda rs: sorted(r[0] for r in rs if r[0] is not None)
                t1, t2 = ttft(r1), ttft(r2)
                agent[n] = {
                    "prompt_tokens_turn1_mean": round(sum(r[3] for r in r1) / n),
                    "turn1_ttft_median_s": round(t1[len(t1) // 2], 2), "turn1_ttft_max_s": round(t1[-1], 2),
                    "turn1_prefill_tok_s_aggregate": round(sum(r[3] for r in r1) / max(t1[-1], 1e-6), 1),
                    "turn1_wall_s": round(w1, 2),
                    "turn2_ttft_median_s": round(t2[len(t2) // 2], 2), "turn2_ttft_max_s": round(t2[-1], 2),
                    "turn2_wall_s": round(w2, 2),
                    "turn2_cached_tokens_mean": (sum(r[4] or 0 for r in r2) / n) if any(r[4] is not None for r in r2) else None,
                    "prefix_cache_hit_rate_turn1": round(h1 / q1, 3) if q1 else None,
                    "prefix_cache_hit_rate_turn2": round(h2 / q2, 3) if q2 else None,
                }
                print("agent", n, agent[n], flush=True)
            res["agent"] = agent

            tools = [{"type": "function", "function": {
                "name": "read_file", "description": "Read a file from the repository.",
                "parameters": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}}}]
            r = await chat(s, [{"role": "user", "content": "Open requests/sessions.py and tell me what Session.send does."}],
                           512, tools=tools)
            res["tool_call"] = {"calls": r[6], "text": r[5][:300]}
            print("tool", res["tool_call"], flush=True)

    asyncio.run(run_all())
    res["total_s"] = round(time.time() - T0, 1)
    proc.terminate()
    with open("/out/bench.json", "w") as f:
        json.dump(res, f, indent=1)
    out_vol.commit()
    return res


@app.local_entrypoint()
def main(quant: str = "fp8"):
    print("parser:", fetch_parser.remote())
    res = bench.remote(quant)
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/bench.json", "w") as f:
        json.dump(res, f, indent=1)


@app.function(image=image, cpu=2, memory=8192, timeout=600)
def vllm_help():
    import subprocess

    ver = subprocess.run(["python", "-c", "import vllm; print(vllm.__version__)"], capture_output=True, text=True).stdout
    code = ("import dataclasses; from vllm.engine.arg_utils import EngineArgs; "
            "print('\\n'.join(f.name for f in dataclasses.fields(EngineArgs)))")
    h = subprocess.run(["python", "-c", code], capture_output=True, text=True)
    h = h.stdout + h.stderr[-2000:]
    keep = [ln for ln in h.splitlines() if any(k in ln.lower() for k in ("mamba", "prefix", "quantiz", "hybrid", "ssm"))]
    return ver + "\n".join(keep)


@app.local_entrypoint()
def help_main():
    print(vllm_help.remote())
