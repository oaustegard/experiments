"""Serving variants for the pi-lanes L40S, measured the way the lanes use the server.

Benchmark round 2 (results/bench_r2.json) ran 18-20 lanes on a KV cache of 6.15 GiB: the cache
sat at 86-99% with preemptions, about 43% of each prompt came from the prefix cache, and each
lane got about 16 output tokens a second. This job measures, per variant, in one GPU container:

  kv       the KV cache vLLM allocates (tokens) and the MoE kernel it picked, from its log
  decode   per-lane and total output tok/s at 1, 4, 8, 12 and 16 lanes, each lane with its own
           ~40K-token prompt already in the cache (agent contexts are 30-80K tokens)
  turns    4 conversations x 4 turns in the shape pi sends: thinking on, the reply's reasoning
           replayed in the next request, a ~2K-token tool result appended; cached prompt tokens
           per turn from usage.prompt_tokens_details
  tool     one tool call through the qwen3_coder parser (a sanity check for a new variant)

Variants (VARIANTS): fp8 is lanes.py's server without --gpu-memory-utilization 0.90 (vLLM 0.35's
extensible KV cache then takes the memory that 0.90 left idle); fp8_marlin swaps the Triton FP8
MoE kernel for Marlin W8A16; w4a16 serves QubridAI's int4 copy of the same model (compressed-
tensors, group 64, made with llm-compressor's data-free model_free_ptq), loaded without
--trust-remote-code.

  python3 /home/user/claude-workspace/scripts/modal_relay.py --dir . --out results/ -- run tune.py::main
  ... -- run tune.py::main --variants fp8,w4a16
"""
import json
import os
import time

import modal

MP = "/weights/cascade3"
W4 = "/weights/cascade3-w4a16"
W4_REPO = "QubridAI/Nemotron-Labs-Cascade-3-30B-A3B-W4A16"
app = modal.App("cascade3-tune")
weights = modal.Volume.from_name("cascade3-weights")
image = (
    modal.Image.debian_slim(python_version="3.12")
    .pip_install("vllm>=0.34", "huggingface_hub>=0.34", "aiohttp", "hf_xet")
    .env({"VLLM_USE_DEEP_GEMM": "0"})
)
COMMON = [
    "--served-model-name", "nemotron-cascade-3", "--host", "127.0.0.1", "--port", "8000",
    "--max-model-len", "131072", "--enable-prefix-caching", "--enable-mamba-shared-prefix-checkpoint",
    "--mamba-ssm-cache-dtype", "float32", "--max-num-batched-tokens", "16384", "--max-num-seqs", "64",
    "--enable-auto-tool-choice", "--tool-call-parser", "qwen3_coder", "--reasoning-parser", "nano_v3",
    "--reasoning-parser-plugin", f"{MP}/scripts/nano_v3_reasoning_parser.py", "--generation-config", "vllm",
    "--enable-prompt-tokens-details",
]
FP8 = [MP, "--dtype", "bfloat16", "--quantization", "fp8", "--trust-remote-code"]
VARIANTS = {
    "fp8": FP8,
    "fp8_marlin": FP8 + ["--moe-backend", "marlin"],
    "w4a16": [W4, "--dtype", "bfloat16"],
}
LOG_KEYS = ("MoE", "moe", "Marlin", "marlin", "KV cache", "block_size", "block size", "Memory after warmup",
            "Maximum concurrency", "Loading weights took", "Model loading took", "init engine", "quantiz",
            "WARNING", "ERROR", "Error")


@app.function(image=image, cpu=4, memory=16384, timeout=3600, volumes={"/weights": weights})
def fetch_w4a16() -> dict:
    """Download the int4 checkpoint's weights, config and tokenizer (no code) to the weights volume."""
    from huggingface_hub import snapshot_download

    t = time.time()
    if not os.path.exists(f"{W4}/model.safetensors.index.json"):
        snapshot_download(W4_REPO, local_dir=W4,
                          allow_patterns=["*.safetensors", "*.json", "chat_template.jinja", "LICENSE", "NOTICE"])
        weights.commit()
    size = sum(os.path.getsize(os.path.join(W4, f)) for f in os.listdir(W4) if os.path.isfile(os.path.join(W4, f)))
    return {"gb": round(size / 1e9, 2), "seconds": round(time.time() - t, 1)}


_FILES = []


def source_files():
    """Python files of the installed vllm package, listed once (sorted, so lanes get the same text
    in every variant)."""
    import glob
    import importlib.util

    if not _FILES:
        root = os.path.dirname(importlib.util.find_spec("vllm").origin)
        _FILES.extend(f for f in sorted(glob.glob(f"{root}/**/*.py", recursive=True)) if os.path.getsize(f) > 2000)
    if not _FILES:
        raise RuntimeError("no source files found for prompts")
    return _FILES


def stdlib_text(i, chars):
    """A distinct block of real Python source for lane i, about chars long."""
    files = source_files()
    out, n, k = [], 0, (i * 97) % len(files)
    while n < chars:
        try:
            body = open(files[k % len(files)], errors="replace").read()
        except OSError:
            body = ""
        out.append(f"# file: {files[k % len(files)]}\n{body}")
        n += len(body)
        k += 1
    return "".join(out)[:chars]


async def chat(s, body):
    """Stream one chat completion; return a dict of timings, usage and the reply."""
    body = {"model": "nemotron-cascade-3", "stream": True, "stream_options": {"include_usage": True},
            "temperature": 1.0, "top_p": 0.95} | body
    t0 = time.time()
    ttft, usage, text, reasoning, calls = None, {}, [], [], {}
    async with s.post("http://127.0.0.1:8000/v1/chat/completions", json=body) as r:
        if r.status != 200:
            return {"error": f"{r.status}: {(await r.text())[:500]}"}
        async for raw in r.content:
            line = raw.decode().strip()
            if not line.startswith("data: ") or line == "data: [DONE]":
                continue
            ev = json.loads(line[6:])
            if ev.get("usage"):
                usage = ev["usage"]
            for ch in ev.get("choices", []):
                d = ch.get("delta", {})
                if ttft is None and (d.get("content") or d.get("reasoning") or d.get("reasoning_content") or d.get("tool_calls")):
                    ttft = time.time() - t0
                text.append(d.get("content") or "")
                reasoning.append(d.get("reasoning") or d.get("reasoning_content") or "")
                for tc in d.get("tool_calls") or []:
                    c = calls.setdefault(tc.get("index", 0), {"name": "", "arguments": ""})
                    fn = tc.get("function") or {}
                    c["name"] += fn.get("name") or ""
                    c["arguments"] += fn.get("arguments") or ""
    total = time.time() - t0
    det = usage.get("prompt_tokens_details") or {}
    return {"ttft": ttft, "total": total, "out": usage.get("completion_tokens", 0), "prompt": usage.get("prompt_tokens", 0),
            "cached": det.get("cached_tokens"), "text": "".join(text), "reasoning": "".join(reasoning),
            "calls": list(calls.values())}


async def metrics(s):
    async with s.get("http://127.0.0.1:8000/metrics") as r:
        txt = await r.text()
    out = {}
    for line in txt.splitlines():
        if line.startswith("#"):
            continue
        for n in ("vllm:prefix_cache_queries_total", "vllm:prefix_cache_hits_total", "vllm:num_preemptions_total"):
            if line.startswith(n):
                out[n] = out.get(n, 0.0) + float(line.rsplit(" ", 1)[1])
    return out


async def measure(lanes=(1, 4, 8, 12, 16), ctx_chars=140_000, gen=384):
    import asyncio

    import aiohttp

    res = {}
    conn = aiohttp.TCPConnector(limit=128)
    async with aiohttp.ClientSession(connector=conn, timeout=aiohttp.ClientTimeout(total=1800)) as s:
        await chat(s, {"messages": [{"role": "user", "content": "Say hi."}], "max_tokens": 8,
                       "chat_template_kwargs": {"enable_thinking": False}})
        texts = [stdlib_text(i, ctx_chars) for i in range(max(lanes))]
        msgs = [[{"role": "system", "content": "You are a careful code reviewer."},
                 {"role": "user", "content": t + "\n\nDescribe every function above, one paragraph each."}] for t in texts]
        dec = {}
        for b in lanes:
            t = time.time()  # prefill the prompts first so the timed pass measures generation
            pre = await asyncio.gather(*[chat(s, {"messages": m, "max_tokens": 1,
                                                  "chat_template_kwargs": {"enable_thinking": False}}) for m in msgs[:b]])
            pre_s = time.time() - t
            m0 = await metrics(s)
            t = time.time()
            rs = await asyncio.gather(*[chat(s, {"messages": m, "max_tokens": gen, "ignore_eos": True,
                                                 "chat_template_kwargs": {"enable_thinking": False}}) for m in msgs[:b]])
            wall = time.time() - t
            m1 = await metrics(s)
            ok = [r for r in rs if "error" not in r and r["ttft"] is not None and r["total"] > r["ttft"]]
            per = [r["out"] / (r["total"] - r["ttft"]) for r in ok]
            dec[b] = {"prompt_tokens_mean": round(sum(r.get("prompt", 0) for r in pre) / b),
                      "prefill_s": round(pre_s, 2),
                      "per_lane_tok_s": round(sum(per) / len(per), 1) if per else None,
                      "aggregate_tok_s": round(sum(r["out"] for r in ok) / wall, 1),
                      "ttft_max_s": round(max(r["ttft"] for r in ok), 2) if ok else None, "wall_s": round(wall, 2),
                      "preemptions": m1.get("vllm:num_preemptions_total", 0) - m0.get("vllm:num_preemptions_total", 0),
                      "errors": [r["error"] for r in rs if "error" in r][:2]}
            print("decode", b, dec[b], flush=True)
        res["decode"] = dec

        # pi-shaped turns: thinking on, reasoning replayed, a tool result appended each turn
        async def convo(i):
            m = [{"role": "system", "content": "You are a coding agent. Work in short steps."},
                 {"role": "user", "content": stdlib_text(100 + i, 60_000) + "\n\nFind one bug in the code above and explain the fix."}]
            turns = []
            for k in range(4):
                r = await chat(s, {"messages": m, "max_tokens": 700, "thinking_token_budget": 400,
                                   "chat_template_kwargs": {"enable_thinking": True}})
                if "error" in r:
                    turns.append({"error": r["error"]})
                    break
                turns.append({"prompt": r["prompt"], "cached": r["cached"], "out": r["out"], "ttft": round(r["ttft"] or 0, 2)})
                m = m + [{"role": "assistant", "content": r["text"] or "Checking.", "reasoning": r["reasoning"]},
                         {"role": "user", "content": "Tool output:\n" + stdlib_text(200 + 10 * i + k, 7_000)}]
            return turns

        m0 = await metrics(s)
        convs = await asyncio.gather(*[convo(i) for i in range(4)])
        m1 = await metrics(s)
        q = m1.get("vllm:prefix_cache_queries_total", 0) - m0.get("vllm:prefix_cache_queries_total", 0)
        h = m1.get("vllm:prefix_cache_hits_total", 0) - m0.get("vllm:prefix_cache_hits_total", 0)
        later = [t for c in convs for t in c[1:] if t.get("cached") is not None]
        res["turns"] = {"conversations": convs, "hit_rate_all": round(h / q, 3) if q else None,
                        "cached_share_turns_2_4": round(sum(t["cached"] for t in later) / max(1, sum(t["prompt"] for t in later)), 3)}
        print("turns", json.dumps(res["turns"])[:1500], flush=True)

        tools = [{"type": "function", "function": {
            "name": "read", "description": "Read a file.",
            "parameters": {"type": "object", "properties": {"path": {"type": "string"}}, "required": ["path"]}}}]
        r = await chat(s, {"messages": [{"role": "user", "content": "Read src/app.py and tell me what main() does."}],
                           "max_tokens": 1500, "tools": tools, "thinking_token_budget": 512,
                           "chat_template_kwargs": {"enable_thinking": True}})
        res["tool"] = {"calls": r.get("calls"), "text": (r.get("text") or "")[:200], "error": r.get("error")}
        print("tool", res["tool"], flush=True)
    return res


def stop_group(proc):
    """Stop vLLM and its engine process, then wait until the GPU memory is free again."""
    import signal
    import subprocess

    for sig, wait in ((signal.SIGTERM, 60), (signal.SIGKILL, 30)):
        try:
            os.killpg(proc.pid, sig)
        except ProcessLookupError:
            break
        try:
            proc.wait(wait)
            break
        except subprocess.TimeoutExpired:
            continue
    for _ in range(60):
        used = subprocess.run(["nvidia-smi", "--query-gpu=memory.used", "--format=csv,noheader,nounits"],
                              capture_output=True, text=True).stdout.strip()
        if used.isdigit() and int(used) < 2000:
            return
        time.sleep(2)


@app.function(image=image, gpu="L40S", cpu=8, memory=65536, timeout=3600, volumes={"/weights": weights})
def run_variants(names: list) -> dict:
    import asyncio
    import subprocess
    import urllib.request

    out = {}
    for name in names:
        t0 = time.time()
        log = open(f"/tmp/vllm-{name}.log", "w")  # noqa: SIM115 -- open for the server process lifetime
        proc = subprocess.Popen(["vllm", "serve"] + VARIANTS[name] + COMMON, stdout=log, stderr=subprocess.STDOUT,
                                start_new_session=True)
        ready = False
        while time.time() - t0 < 1200 and proc.poll() is None:
            try:
                ready = urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=5).status == 200
            except OSError:
                pass
            if ready:
                break
            time.sleep(2)
        log.flush()
        text = open(f"/tmp/vllm-{name}.log", errors="replace").read()
        keep = [ln[-400:] for ln in text.splitlines() if any(k in ln for k in LOG_KEYS)]
        r = {"ready": ready, "ready_s": round(time.time() - t0, 1), "log": keep[-60:]}
        print(name, "ready" if ready else "FAILED", r["ready_s"], flush=True)
        if ready:
            try:
                r |= asyncio.run(measure())
            except Exception as e:  # noqa: BLE001 -- keep the other variants
                import traceback

                r["error"] = traceback.format_exc()[-3000:]
                print(name, "measure failed:", r["error"], flush=True)
        else:
            r["log_tail"] = text[-4000:]
        stop_group(proc)
        r["seconds"] = round(time.time() - t0, 1)
        out[name] = r
    return out


@app.local_entrypoint()
def main(variants: str = "fp8,w4a16,fp8_marlin"):
    names = variants.split(",")
    res = {"started": time.time()}
    if "w4a16" in names:
        res["fetch_w4a16"] = fetch_w4a16.remote()
        print("fetch", res["fetch_w4a16"], flush=True)
    res["variants"] = run_variants.remote(names)
    os.makedirs("relay-out", exist_ok=True)
    with open("relay-out/tune.json", "w") as f:
        json.dump(res, f, indent=1)
    print(json.dumps({k: {kk: v.get(kk) for kk in ("ready_s", "decode")} for k, v in res["variants"].items()}, indent=1))
