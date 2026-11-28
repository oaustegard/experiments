#!/usr/bin/env python3
"""inkling-batch: a stdio MCP server that runs Inkling 2 Mini on erisinky's lane-batched engine, so Claude Code can
fan independent work out across many lanes of one GPU and get hundreds of tokens per second in total.

What it is and is not (measured 2026-11-27 on an M5 Max, see experiments/inkling-fact-forwarding/ENGINE.md):
  * Aggregate decode: about 120 tok/s at 4 lanes, 200 at 8, 340 at 16, 550 at 32, 830-910 at 64, against about
    105 tok/s for the single-stream engine behind `inkling-fast`. Each lane gets slower (24 tok/s at 8 lanes,
    13-14 at 64), so this raises THROUGHPUT for independent items; it does not make one answer arrive sooner.
  * Prefill does not parallelise (about 3.5-4k tok/s however the text is split), so a batch of long prompts is
    prefill-bound. Lanes pay for decode-heavy work and for many samples of one prompt (one shared prefill).
  * A lane's output is not bit-identical to the same prompt run alone, and depends on what runs beside it.

Each call starts the engine, runs one batch and exits, so no GPU memory is held between calls (model load takes
about 0.1 s once the file is in the page cache, about 6 s cold). Calls are served one at a time.

Standard library only. The engine is a child process: no network port, nothing leaves the machine. The tools take
text in and give text out; the model gets no file, shell or network access.

Tools:
  batch_map        N independent prompts, one lane each (continuous batching if N > lanes)
  batch_samples    N samples of ONE prompt from one shared prefill (self-consistency, vote, pass@n), optional answer tally
  batch_split_ask  EXPERIMENTAL divide-and-conquer: split a long text into shards, extract facts per shard in lanes,
                   then answer from the pooled facts with a vote. Accuracy benefit is NOT established.
  batch_status     engine, model, power state and GPU contention

Needs the engine built from upstream erisinky 4be5bed with erisinky-batch-json.patch (next to this file; adds `batch-json`).

Environment (all optional):
  INKLING_WORKSPACE          root for `file` inputs and the default paths (default: cwd)
  INKLING_BATCH_BIN          engine binary (default <workspace>/tools/erisinky-batch/target/release/inkling)
  INKLING_BATCH_MODEL        GGUF (default LM Studio's Inkling-2-Mini-Q4_K_M.gguf)
  INKLING_BATCH_CTX_CAP      largest context a call may use, in tokens (default 65536)
  INKLING_BATCH_MAX_LANES    most lanes in one call (default 64)
  INKLING_BATCH_MAX_MEM_GB   GPU working-memory budget for lanes in GiB (default 48; the engine also caps itself)
"""
from __future__ import annotations

import glob
import json
import math
import os
import re
import signal
import subprocess
import sys
import tempfile
import time
from collections import Counter
from typing import Any

# Path components that look like credentials, matched on names not contents. Same pattern as inkling_mcp.py
# (copied so this file stands alone).
_SECRET_NAME = re.compile(
    r"^\.env|\.pem$|\.key$|\.p12$|\.pfx$|\.keychain|^id_(rsa|ed25519|ecdsa|dsa)|"
    r"^\.(aws|ssh|kube|netrc|npmrc|pgpass|git-credentials)$|credential|secret",
    re.IGNORECASE,
)

SERVER_NAME = "inkling-batch"
SERVER_VERSION = "0.1.0"
SUPPORTED_PROTOCOLS = ("2025-06-18", "2025-03-26", "2024-11-05")

DEFAULT_MODEL = os.path.expanduser(
    "~/.lmstudio/models/lmstudio-community/Inkling-2-Mini-GGUF/Inkling-2-Mini-Q4_K_M.gguf")
CTX_CAP = int(os.environ.get("INKLING_BATCH_CTX_CAP", "65536"))
MAX_LANES = int(os.environ.get("INKLING_BATCH_MAX_LANES", "64"))
MEM_BUDGET_GIB = float(os.environ.get("INKLING_BATCH_MAX_MEM_GB", "48"))

MAX_PROMPTS = 256
MAX_PROMPT_CHARS = 400_000
MAX_TOTAL_CHARS = 4_000_000
MAX_SYSTEM_CHARS = 20_000
MAX_TOKENS_CAP = 8192
# Measured 2026-11-28 on the CSV-splitter task (inkling-lane-batching): with thinking=low, reasoning took
# 841-2,867 tokens (median ~1,600) and the answer 319-561, so a 2,000 cap truncated 7 of 16 lanes and 4,000 left
# only ~17% margin. Without thinking the answers were 250-400 tokens. A short default silently loses lanes.
DEFAULT_MAX_TOKENS = 2048              # thinking off
DEFAULT_MAX_TOKENS_THINKING = 6000     # thinking low/medium/high
MAX_DEADLINE_S = 900.0
DEFAULT_DEADLINE_S = 300.0             # thinking off
DEFAULT_DEADLINE_THINKING_S = 600.0    # a 6,000-token lane at 64 lanes (~13 tok/s each) needs ~460 s
CHARS_PER_TOKEN = 3.0          # deliberately pessimistic for code and markdown
SWA_MIB_PER_LANE = 160.0       # sliding-window layers: 1,024 tokens x 160 KiB (erisinky README)
FULL_KIB_PER_TOKEN = 32.0      # global layers (erisinky README)
FILE_MAX_BYTES = 2_000_000
THINKING = ("off", "low", "medium", "high")
# Benchmarks wait on the GPU and show almost no CPU, so they are flagged whenever they exist. Servers sit idle with
# the model loaded, so they are flagged only when they use real CPU.
BENCH_NAMES = re.compile(r"llama-bench|llama-cli|llama-perplexity|bench-batch|inkling bench|inkling-ikv")
SERVER_NAMES = re.compile(r"llama-server|mlx_lm|ollama|/inkling( |$)|Unsloth")
SHELL_OR_TOOL = re.compile(r"^(/\S*/)?(zsh|bash|sh|dash|pgrep|pkill|ps|grep|egrep|rg|tail|cat|watch|time|timeout)(\s|$)")
MIN_SHARD_CHARS = 500
ANSWER_LINE = re.compile(r"^[ \t>*_`#-]*ANSWER[ \t*_`]*:[ \t*_`]*(.+?)[ \t*_`]*$", re.I | re.M)

CAVEAT = ("Output is from a small local model and is unverified: check it against real state before relying on it. "
          "Lane output is not bit-identical to a solo run.")


def _log(msg: str) -> None:
    sys.stderr.write(f"[inkling-batch] {msg}\n")
    sys.stderr.flush()


class ToolInputError(Exception):
    pass


class BackendError(Exception):
    pass


# --------------------------------------------------------------------------- configuration

def _workspace() -> str:
    return os.path.realpath(os.environ.get("INKLING_WORKSPACE") or os.getcwd())


def _bin() -> str:
    return os.environ.get("INKLING_BATCH_BIN") or os.path.join(
        _workspace(), "tools", "erisinky-batch", "target", "release", "inkling")


def _model() -> str:
    return os.environ.get("INKLING_BATCH_MODEL") or DEFAULT_MODEL


# --------------------------------------------------------------------------- input validation

def _int(args: dict, name: str, default: int, lo: int, hi: int) -> int:
    v = args.get(name, default)
    if isinstance(v, bool) or not isinstance(v, int):
        raise ToolInputError(f"{name} must be an integer")
    if not lo <= v <= hi:
        raise ToolInputError(f"{name} must be between {lo} and {hi}")
    return v


def _num(args: dict, name: str, default: float, lo: float, hi: float, lo_open: bool = False) -> float:
    v = args.get(name, default)
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise ToolInputError(f"{name} must be a number")
    if (v <= lo if lo_open else v < lo) or v > hi:
        raise ToolInputError(f"{name} must be in {'(' if lo_open else '['}{lo}, {hi}]")
    return float(v)


def _str(args: dict, name: str, limit: int, required: bool = False) -> str | None:
    v = args.get(name)
    if v is None:
        if required:
            raise ToolInputError(f"{name} is required")
        return None
    if not isinstance(v, str):
        raise ToolInputError(f"{name} must be a string")
    if required and not v.strip():
        raise ToolInputError(f"{name} must not be empty")
    if len(v) > limit:
        raise ToolInputError(f"{name} is {len(v)} characters; the limit is {limit}")
    return v


def _sampling(args: dict, default_max_tokens: int | None = None, default_thinking: str = "off") -> dict:
    thinking = args.get("thinking", default_thinking)
    if thinking not in THINKING:
        raise ToolInputError(f"thinking must be one of {', '.join(THINKING)}")
    # Reasoning tokens count against max_tokens, so the default cap and deadline depend on the thinking level.
    if default_max_tokens is None:
        default_max_tokens = DEFAULT_MAX_TOKENS if thinking == "off" else DEFAULT_MAX_TOKENS_THINKING
    default_deadline = DEFAULT_DEADLINE_S if thinking == "off" else DEFAULT_DEADLINE_THINKING_S
    temp = args.get("temperature", 1.0)
    if isinstance(temp, bool) or not isinstance(temp, (int, float)) or not 0 < temp <= 2:
        raise ToolInputError("temperature must be in (0, 2]; greedy decoding loops on this model, so 0 is refused")
    seed = args.get("seed")
    if seed is not None and (isinstance(seed, bool) or not isinstance(seed, int) or seed < 0):
        raise ToolInputError("seed must be a non-negative integer")
    return {
        "max_tokens": _int(args, "max_tokens", default_max_tokens, 1, MAX_TOKENS_CAP),
        "thinking": thinking,
        "temperature": float(temp),
        "top_p": _num(args, "top_p", 0.95, 0.0, 1.0, lo_open=True),
        "top_k": _int(args, "top_k", 64, 1, 64),   # the engine's GPU sampler clamps top-k to 64
        "seed": seed,
        "deadline_s": _num(args, "deadline_s", default_deadline, 1.0, MAX_DEADLINE_S),
        "include_reasoning": bool(args.get("include_reasoning", False)),
        "max_output_chars": _int(args, "max_output_chars", 6000, 200, 100_000),
    }


def _read_workspace_file(rel: str) -> str:
    """Read a text file inside the workspace, refusing escapes, secret-named files, binaries and huge files."""
    ws = _workspace()
    path = os.path.realpath(os.path.join(ws, rel))
    if path != ws and not path.startswith(ws + os.sep):
        raise ToolInputError("file must be inside the workspace")
    relp = os.path.relpath(path, ws)
    if any(_SECRET_NAME.search(part) for part in relp.split(os.sep)):
        raise ToolInputError("file name looks like a secret and is refused")
    if not os.path.isfile(path):
        raise ToolInputError(f"no such file: {rel}")
    if os.path.getsize(path) > FILE_MAX_BYTES:
        raise ToolInputError(f"file is larger than {FILE_MAX_BYTES} bytes")
    with open(path, "rb") as f:
        raw = f.read()
    if b"\0" in raw[:8192]:
        raise ToolInputError("file looks binary")
    return raw.decode("utf-8", errors="replace")


# --------------------------------------------------------------------------- machine state

def _power_state() -> dict:
    try:
        out = subprocess.run(["pmset", "-g"], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return {"known": False, "low_power": False}
    low = False
    for line in out.splitlines():
        m = re.match(r"\s*(lowpowermode|powermode)\s+(\d+)", line)
        if m and ((m.group(1) == "lowpowermode" and m.group(2) == "1") or (m.group(1) == "powermode" and m.group(2) == "1")):
            low = True
    return {"known": True, "low_power": low}


def _busy_processes() -> list[str]:
    """GPU-heavy neighbours: other Inkling/llama/mlx processes using real CPU. A hint, not a lock."""
    try:
        out = subprocess.run(["ps", "-axo", "pid=,pcpu=,command="], capture_output=True, text=True, timeout=10).stdout
    except (OSError, subprocess.SubprocessError):
        return []
    found = []
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) < 3 or str(os.getpid()) == parts[0]:
            continue
        try:
            cpu = float(parts[1])
        except ValueError:
            continue
        cmd = parts[2]
        if "inkling_batch_mcp" in cmd or "inkling_fast_mcp" in cmd or "inkling_mcp" in cmd:
            continue
        if SHELL_OR_TOOL.match(cmd):      # a shell or pgrep/grep whose command LINE merely mentions a benchmark
            continue
        if BENCH_NAMES.search(cmd) or (cpu >= 5.0 and SERVER_NAMES.search(cmd)):
            found.append(f"pid {parts[0]} {cpu:.0f}% {cmd[:90]}")
    return found[:5]


# --------------------------------------------------------------------------- progress

def _read_last_json(path: str) -> dict | None:
    """Last complete JSON line of a growing file, or None."""
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            size = f.tell()
            f.seek(max(0, size - 4096))
            tail = f.read().decode("utf-8", errors="replace")
    except OSError:
        return None
    for line in reversed(tail.splitlines()):
        line = line.strip()
        if line.startswith("{") and line.endswith("}"):
            try:
                return json.loads(line)
            except json.JSONDecodeError:
                continue
    return None


def _status_path() -> str:
    return os.environ.get("INKLING_BATCH_PROGRESS_FILE") or os.path.join(_workspace(), ".inkling-out", "batch-progress.json")


class Progress:
    """Progress for the call in flight, reported three ways: MCP `notifications/progress` when the client sent a
    progressToken, a JSON status file anyone can `watch cat`, and one stderr line per update."""

    def __init__(self) -> None:
        self.token: Any = None
        self.tool = ""
        self.stage = ""
        self.base = 0.0       # tokens generated by earlier engine calls of this tool call (keeps `progress` rising)
        self.tick = 0
        self.t_call = 0.0
        self.t_decode: float | None = None
        self.g_decode = 0
        self.message = ""

    def begin(self, tool: str, token: Any) -> None:
        self.token, self.tool, self.stage, self.base, self.tick = token, tool, "", 0.0, 0
        self.t_call, self.t_decode, self.message = time.time(), None, "starting"
        self._write_status(finished=False)

    def set_stage(self, stage: str) -> None:
        self.stage = stage
        self.t_decode = None

    def update(self, snap: dict, prompt_tok_est: int) -> None:
        phase, of = snap.get("phase", 0), snap.get("of", 0)
        done, gen, t = snap.get("done", 0), snap.get("gen_tokens", 0), snap.get("t", 0.0)
        if phase == 0:
            msg = "loading the engine"
        elif phase == 1:
            self.t_decode = None
            msg = f"prefilling: {snap.get('prefilled', 0)}/{of} prompts started (about {prompt_tok_est} prompt tokens in all)"
        else:
            if self.t_decode is None:
                self.t_decode, self.g_decode = t, gen
            rate = (gen - self.g_decode) / (t - self.t_decode) if t - self.t_decode >= 1.5 else None
            msg = f"decoding: {done}/{of} done, {gen} tokens" + (f", {rate:.0f} tok/s" if rate else "")
        self.message = (f"{self.stage}: " if self.stage else "") + msg
        self.tick += 1
        value = self.base + gen + self.tick * 1e-3          # strictly increasing, as the protocol requires
        _log(self.message)
        if self.token is not None:
            _write({"jsonrpc": "2.0", "method": "notifications/progress",
                    "params": {"progressToken": self.token, "progress": round(value, 3), "message": self.message}})
        self._write_status(finished=False, extra={"done": done, "of": of, "gen_tokens": gen, "phase": phase})

    def end_call(self, gen_tokens: int) -> None:
        self.base += gen_tokens

    def finish(self, ok: bool) -> None:
        self.message = ("finished" if ok else "stopped with an error") + (f" ({self.stage})" if self.stage else "")
        self._write_status(finished=True, extra={"ok": ok})

    def _write_status(self, finished: bool, extra: dict | None = None) -> None:
        body = {"tool": self.tool, "stage": self.stage, "message": self.message, "finished": finished,
                "elapsed_s": round(time.time() - self.t_call, 1), "updated": time.strftime("%Y-%m-%dT%H:%M:%S"),
                "pid": os.getpid(), **(extra or {})}
        path = _status_path()
        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            tmp = path + ".tmp"
            with open(tmp, "w") as f:
                json.dump(body, f)
            os.replace(tmp, path)
        except OSError:
            pass


PROGRESS = Progress()


# --------------------------------------------------------------------------- engine

def _gpu_lease(wait_s: float):
    """Take a shared GPU lease (experiments/_lib/gpulease.py) for one engine call. Returns (info, context).

    Waits up to wait_s while an exclusive job (a benchmark) holds or has requested the GPU; then
    raises BackendError naming it. Without the lease module the call runs unleased."""
    root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
    if root not in sys.path:
        sys.path.insert(0, root)
    try:
        from _lib.gpulease import LeaseTimeout, lease
    except ImportError:
        import contextlib
        return None, contextlib.nullcontext()
    cm = lease("inkling-batch-mcp", exclusive=False, timeout=wait_s)
    try:
        return cm.__enter__(), cm
    except LeaseTimeout:
        from _lib.gpulease import status
        st = status()
        who = [(h["name"], h["mode"]) for h in st["holders"]] + [(d["name"], "waiting") for d in st["drain_requests"]]
        raise BackendError(f"the GPU is reserved by an exclusive job {who}; waited {wait_s:g} s. Retry later.")


def _esc(s: str) -> str:
    return s.replace("\\", "\\\\").replace("\r", "\\r").replace("\n", "\\n").replace("\t", "\\t")


def _est_tokens(text: str) -> int:
    return int(len(text) / CHARS_PER_TOKEN) + 1


def run_engine(prompts: list[str], sp: dict, *, system: str | None = None, lanes: int | None = None,
               shared_n: int | None = None) -> tuple[list[dict], dict, dict]:
    """Run one batch. Returns (rows sorted by prompt index, engine summary, call meta). Raises BackendError."""
    binary, model = _bin(), _model()
    if not os.path.isfile(binary):
        raise BackendError(f"engine binary not found: {binary}. Build upstream erisinky and apply "
                           f"erisinky-batch-json.patch (see the README), or set INKLING_BATCH_BIN.")
    if not os.path.isfile(model):
        raise BackendError(f"model not found: {model}. Set INKLING_BATCH_MODEL (erisinky needs LM Studio's Q4_K_M file).")
    power = _power_state()
    if power.get("low_power"):
        raise BackendError("macOS Low Power Mode is on, which halves GPU throughput and would make timings meaningless. "
                           "Turn it off and retry.")
    warnings = []
    busy = _busy_processes()
    if busy:
        warnings.append("other GPU-heavy processes are running, so speed will be lower: " + "; ".join(busy))

    n_lanes_req = shared_n if shared_n else (lanes or min(len(prompts), 16))
    sys_tokens = _est_tokens(system or "")
    need = max(_est_tokens(p) for p in prompts) + sys_tokens + 80 + sp["max_tokens"]
    if need > CTX_CAP:
        raise ToolInputError(f"the longest prompt plus max_tokens is about {need} tokens; the cap is {CTX_CAP} "
                             f"(INKLING_BATCH_CTX_CAP). Shorten the input or use batch_split_ask.")
    ctx = min(CTX_CAP, max(1024, math.ceil(need * 1.2 / 64) * 64))
    per_lane_gib = (min(need, 1024) * SWA_MIB_PER_LANE / 1024 + need * FULL_KIB_PER_TOKEN / 1024) / 1024 * 1.25
    fit = max(1, int((MEM_BUDGET_GIB - 1.0) / max(per_lane_gib, 0.01)))
    if shared_n:
        if shared_n > fit:
            raise ToolInputError(f"{shared_n} samples of about {need} tokens need about {shared_n * per_lane_gib:.1f} GiB; "
                                 f"the budget allows {fit} (INKLING_BATCH_MAX_MEM_GB)")
        lanes_used = shared_n
    else:
        lanes_used = max(1, min(n_lanes_req, MAX_LANES, fit))
    mem_gib = min(MEM_BUDGET_GIB, max(2.0, math.ceil(lanes_used * per_lane_gib + 1.0)))

    with tempfile.TemporaryDirectory(prefix="inkling-batch-") as tmp:
        inp, outp = os.path.join(tmp, "in.txt"), os.path.join(tmp, "out.jsonl")
        with open(inp, "w", encoding="utf-8") as f:
            f.write("\n".join(_esc(p) for p in prompts) + "\n")
        cmd = [binary, "batch-json", "-m", model, "--prompts-esc", inp, "--out", outp, "-b", str(lanes_used),
               "-n", str(sp["max_tokens"]), "-c", str(ctx), "--max-mem", f"{mem_gib:g}",
               "--temp", f"{sp['temperature']:g}", "--top-p", f"{sp['top_p']:g}", "--top-k", str(sp["top_k"])]
        if sp["seed"] is not None:
            cmd += ["--seed", str(max(1, sp["seed"]))]
        if system:
            cmd += ["--system", system]
        if sp["thinking"] == "off":
            cmd += ["--think-off", "--effort", "none"]
        else:
            cmd += ["--effort", sp["thinking"]]
        if shared_n:
            cmd += ["--shared"]
        held, lease_cm = _gpu_lease(sp["deadline_s"])
        if held and held.get("waited_s"):
            warnings.append(f"waited {held['waited_s']:g} s for the GPU lease")
        progp, errp = os.path.join(tmp, "progress.jsonl"), os.path.join(tmp, "stderr.txt")
        cmd += ["--progress", progp]
        prompt_tok_est = sum(_est_tokens(p) + sys_tokens for p in prompts) if not shared_n else _est_tokens(prompts[0]) + sys_tokens
        t0 = time.time()
        last_t = None
        try:
            with open(errp, "w") as errf:
                proc = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=errf, text=True, start_new_session=True)
                while True:
                    try:
                        proc.wait(timeout=0.5)
                        break
                    except subprocess.TimeoutExpired:
                        pass
                    if time.time() - t0 > sp["deadline_s"]:
                        try:
                            os.killpg(proc.pid, signal.SIGKILL)
                        except OSError:
                            pass
                        proc.wait()
                        raise BackendError(f"the batch did not finish within {sp['deadline_s']:g} s and was stopped. Use fewer or "
                                           f"shorter prompts, a smaller max_tokens, or a larger deadline_s.")
                    snap = _read_last_json(progp)
                    if snap and snap.get("t") != last_t:
                        last_t = snap["t"]
                        PROGRESS.update(snap, prompt_tok_est)
        finally:
            lease_cm.__exit__(None, None, None)
        snap = _read_last_json(progp)
        if snap:
            PROGRESS.update(snap, prompt_tok_est)
            PROGRESS.end_call(snap.get("gen_tokens", 0))
        with open(errp, encoding="utf-8", errors="replace") as f:
            stderr = f.read()
        wall = time.time() - t0
        rows: list[dict] = []
        summary: dict = {}
        fatal = None
        if os.path.isfile(outp):
            with open(outp, encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line.startswith("{"):
                        continue
                    try:
                        obj = json.loads(line)
                    except json.JSONDecodeError:
                        continue
                    if "summary" in obj:
                        summary = obj["summary"]
                    elif "fatal" in obj:
                        fatal = obj["fatal"]
                    else:
                        rows.append(obj)
        if fatal:
            raise BackendError(f"engine refused the batch: {fatal}")
        if proc.returncode != 0 or not summary:
            tail = (stderr or "").strip().splitlines()[-3:]
            raise BackendError(f"engine failed (exit {proc.returncode}): " + " | ".join(tail)[:400])

    rows.sort(key=lambda r: r["i"])
    gen_s = max(summary.get("gen_ms", 0.0) / 1000.0, 1e-9)
    pre_s = max(summary.get("prompt_ms", 0.0) / 1000.0, 1e-9)
    meta = {
        "lanes_used": lanes_used, "ctx": ctx, "wall_s": round(wall, 2),
        "prompt_tokens": summary.get("prompt_tokens"), "gen_tokens": summary.get("gen_tokens"),
        "prefill_tok_s": round(summary.get("prompt_tokens", 0) / pre_s) if summary.get("prompt_tokens") else None,
        "decode_tok_s_aggregate": round(summary.get("gen_tokens", 0) / gen_s) if summary.get("gen_tokens") else None,
        "peak_batch": summary.get("peak_batch"), "kv_mib": summary.get("kv_mib"),
        "sampling": {k: sp[k] for k in ("temperature", "top_p", "top_k", "thinking", "max_tokens")},
    }
    if warnings:
        meta["warnings"] = warnings
    return rows, summary, meta


def _shape_row(r: dict, sp: dict) -> dict:
    if "error" in r:
        return {"i": r["i"], "error": r["error"], "prompt_tokens": r.get("prompt_tokens")}
    content = r.get("content", "")
    lim = sp["max_output_chars"]
    out = {"i": r["i"], "content": content[:lim], "finish": r["finish"],
           "prompt_tokens": r["prompt_tokens"], "gen_tokens": r["gen_tokens"]}
    if len(content) > lim:
        out["content_truncated_chars"] = len(content) - lim
    if r["finish"] == "length":
        out["note"] = "stopped at max_tokens; raise max_tokens or lower thinking"
    if sp["include_reasoning"]:
        out["reasoning"] = r.get("reasoning", "")[:lim]
    elif r.get("reasoning_tokens"):
        out["reasoning_tokens"] = r["reasoning_tokens"]
    return out


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().strip(".").lower())


def _extract_answer(text: str, pattern: re.Pattern | None) -> str | None:
    rx = pattern or ANSWER_LINE
    matches = list(rx.finditer(text))
    if not matches:
        return None
    m = matches[-1]
    return (m.group(1) if m.groups() else m.group(0)).strip()


def _tally(texts: list[str], pattern: re.Pattern | None) -> dict:
    answers = [_extract_answer(t, pattern) for t in texts]
    keyed: dict[str, list[str]] = {}
    for a in answers:
        if a:
            keyed.setdefault(_norm(a), []).append(a)
    counts = Counter({k: len(v) for k, v in keyed.items()})
    out: dict[str, Any] = {"answers": answers, "unparsed": sum(1 for a in answers if not a)}
    if counts:
        top, n = counts.most_common(1)[0]
        tied = [k for k, c in counts.items() if c == n]
        out.update(majority=keyed[top][0], majority_votes=n, of=len(answers), tied=len(tied) > 1,
                   votes={keyed[k][0]: c for k, c in counts.most_common()})
    else:
        out.update(majority=None, majority_votes=0, of=len(answers), tied=False, votes={})
    return out


# --------------------------------------------------------------------------- tools

def batch_map(args: dict) -> tuple[Any, dict]:
    prompts = args.get("prompts")
    if not isinstance(prompts, list) or not prompts:
        raise ToolInputError("prompts must be a non-empty list of strings")
    if len(prompts) > MAX_PROMPTS:
        raise ToolInputError(f"at most {MAX_PROMPTS} prompts per call")
    if not all(isinstance(p, str) and p.strip() for p in prompts):
        raise ToolInputError("every prompt must be a non-empty string")
    if any(len(p) > MAX_PROMPT_CHARS for p in prompts) or sum(len(p) for p in prompts) > MAX_TOTAL_CHARS:
        raise ToolInputError(f"a prompt is over {MAX_PROMPT_CHARS} characters or the total is over {MAX_TOTAL_CHARS}")
    system = _str(args, "system", MAX_SYSTEM_CHARS)
    sp = _sampling(args)
    lanes = _int(args, "lanes", min(len(prompts), 16), 1, MAX_LANES)
    rows, _summary, meta = run_engine(prompts, sp, system=system, lanes=lanes)
    return [_shape_row(r, sp) for r in rows], meta


def batch_samples(args: dict) -> tuple[Any, dict]:
    prompt = _str(args, "prompt", MAX_PROMPT_CHARS, required=True)
    system = _str(args, "system", MAX_SYSTEM_CHARS)
    n = _int(args, "n", 8, 2, MAX_LANES)
    sp = _sampling(args)
    pattern = None
    rx = _str(args, "answer_regex", 200)
    if rx:
        try:
            pattern = re.compile(rx, re.I | re.M)
        except re.error as e:
            raise ToolInputError(f"answer_regex does not compile: {e}")
    rows, _summary, meta = run_engine([prompt], sp, system=system, shared_n=n)
    shaped = [_shape_row(r, sp) for r in rows]
    result: dict[str, Any] = {"samples": shaped}
    texts = [r.get("content", "") for r in rows]
    if pattern is not None or args.get("tally", False):
        result["tally"] = _tally(texts, pattern)
    meta["note"] = "one shared prefill; lanes differ only by sampling"
    return result, meta


def _split_shards(text: str, k: int) -> list[str]:
    target = max(1, math.ceil(len(text) / k))
    pieces: list[str] = []
    for p in re.split(r"\n[ \t]*\n", text):
        p = p.strip("\n")
        if not p.strip():
            continue
        while len(p) > target * 1.5:
            cut = p.rfind("\n", 0, target)
            if cut < target * 0.5:
                cut = p.rfind(" ", 0, target)
            if cut < target * 0.5:
                cut = target
            pieces.append(p[:cut])
            p = p[cut:].lstrip("\n ")
        pieces.append(p)
    shards: list[str] = []
    cur: list[str] = []
    size = 0
    for piece in pieces:
        cur.append(piece)
        size += len(piece) + 2
        if size >= target and len(shards) < k - 1:
            shards.append("\n\n".join(cur))
            cur, size = [], 0
    if cur:
        shards.append("\n\n".join(cur))
    return shards


R1_TEMPLATE = (
    "You are reading part {i} of {k} of a longer document. Your only job is to extract facts.\n"
    "A question will be answered later by someone who sees only the facts you report. Do NOT answer it.\n"
    "Question: {question}\n\n"
    "List, one per line, every statement in this part that could bear on the question, as a short verbatim quote or a "
    "close paraphrase. Include facts that look irrelevant but might matter, and keep any figures and names exactly. "
    "Do not draw conclusions and do not repeat what other parts might say. If nothing in this part is relevant, "
    "write NONE.\n\n--- PART {i} OF {k} ---\n{shard}\n--- END OF PART {i} ---")

R2_TEMPLATE = (
    "Below are facts extracted from {k} parts of a document. Each part was read separately, so no single reader saw "
    "all of it. Treat remarks about what the answer 'probably' is as opinion; rely only on the stated facts.\n\n"
    "{facts}\n\nQuestion: {question}\n\n"
    "Reason from the facts above only. If they do not determine an answer, say what is missing. End with one final "
    "line of the form `ANSWER: <short answer>`.")


def batch_split_ask(args: dict) -> tuple[Any, dict]:
    question = _str(args, "question", 5000, required=True)
    text, rel = _str(args, "text", MAX_TOTAL_CHARS), _str(args, "file", 1000)
    if bool(text) == bool(rel):
        raise ToolInputError("give exactly one of text or file")
    if rel:
        text = _read_workspace_file(rel)
    assert text is not None
    shards_n = _int(args, "shards", 4, 2, 16)
    answers_n = _int(args, "answers", 4, 1, MAX_LANES)
    sp = _sampling(args, default_thinking="low")   # round 2 thinks, so it gets the thinking cap and deadline
    sp_r1 = dict(sp, max_tokens=_int(args, "fact_tokens", 400, 50, 2000), thinking="off", include_reasoning=False)
    shards_n = min(shards_n, len(text.strip()) // MIN_SHARD_CHARS)
    if shards_n < 2:
        raise ToolInputError(f"the text is too short to split (under {2 * MIN_SHARD_CHARS} characters); "
                             f"ask it directly with batch_samples or batch_map")
    shards = _split_shards(text, shards_n)
    if len(shards) < 2:
        raise ToolInputError("the text is too short to split; ask it directly with batch_samples or batch_map")
    k = len(shards)
    r1_prompts = [R1_TEMPLATE.format(i=i + 1, k=k, question=question, shard=s) for i, s in enumerate(shards)]
    PROGRESS.set_stage(f"round 1 of 2 (extract facts from {k} shards)")
    rows1, _s1, meta1 = run_engine(r1_prompts, sp_r1, lanes=k)
    facts = []
    for i, r in enumerate(rows1):
        if "error" in r:
            raise BackendError(f"shard {i + 1} was refused by the engine ({r['error']}); use more shards")
        facts.append(r.get("content", "").strip() or "NONE")
    pooled = "\n\n".join(f"[Part {i + 1} of {k}]\n{f}" for i, f in enumerate(facts))
    r2_prompt = R2_TEMPLATE.format(k=k, facts=pooled, question=question)
    PROGRESS.set_stage(f"round 2 of 2 (answer from pooled facts, {answers_n} lane(s))")
    if answers_n == 1:
        rows2, _s2, meta2 = run_engine([r2_prompt], sp, lanes=1)
    else:
        rows2, _s2, meta2 = run_engine([r2_prompt], sp, shared_n=answers_n)
    texts = [r.get("content", "") for r in rows2]
    tally = _tally(texts, None)
    lim = sp["max_output_chars"]
    result = {
        "answer": tally["majority"],
        "votes": tally["votes"], "majority_votes": tally["majority_votes"], "of": tally["of"],
        "tied": tally["tied"], "unparsed": tally["unparsed"],
        "shards": [{"part": i + 1, "chars": len(s), "facts": f[:lim], "finish": rows1[i]["finish"]}
                   for i, (s, f) in enumerate(zip(shards, facts))],
        "first_full_answer": texts[0][:lim] if texts else "",
        "experimental": ("Fact forwarding across lanes. Whether this beats reading the whole text in one lane is being "
                         "tested in experiments/inkling-fact-forwarding and is NOT established. On a text that fits "
                         "one lane, splitting did not shorten prefill; compare against batch_samples on the full text."),
    }
    meta = {"round1_extract": meta1, "round2_answer": meta2,
            "wall_s": round(meta1["wall_s"] + meta2["wall_s"], 2),
            "shard_count": k, "answers": answers_n}
    return result, meta


def batch_status(_args: dict) -> tuple[Any, dict]:
    binary, model = _bin(), _model()
    info: dict[str, Any] = {
        "engine": binary, "engine_exists": os.path.isfile(binary),
        "model": model, "model_exists": os.path.isfile(model),
        "model_gib": round(os.path.getsize(model) / 2**30, 1) if os.path.isfile(model) else None,
        "ctx_cap": CTX_CAP, "max_lanes": MAX_LANES, "mem_budget_gib": MEM_BUDGET_GIB,
        "power": _power_state(), "busy_processes": _busy_processes(),
        "progress_file": _status_path(),
    }
    if info["engine_exists"]:
        try:
            helptext = subprocess.run([binary, "--help"], capture_output=True, text=True, timeout=20)
            info["supports_batch_json"] = "batch-json" in (helptext.stdout + helptext.stderr)
        except (OSError, subprocess.SubprocessError):
            info["supports_batch_json"] = None
    info["note"] = ("Aggregate decode grows with lanes (about 120 tok/s at 4, 200 at 8, 340 at 16, 830-910 at 64 on "
                    "an M5 Max) but each lane slows down; prefill does not parallelise.")
    return info, {}


# --------------------------------------------------------------------------- transcript_ask
# Path-in, summary-out questions about a long session transcript, answered in local lanes.
# Design and benchmark: transcript-lanes/PLAN.md. Claude passes a path and task text, never transcript text.

TA_SECRET_PATTERNS = [re.compile(p) for p in (   # the patterns of subagent-context-filter/chunking.py
    r"ghp_[A-Za-z0-9]{36}", r"github_pat_[A-Za-z0-9_]{20,}", r"gh[osu]_[A-Za-z0-9]{36}",
    r"sk-[A-Za-z0-9_\-]{20,}", r"AKIA[0-9A-Z]{16}", r"eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}",
    r"xox[abp]-[A-Za-z0-9-]{10,}")]
TA_SUMMARY_TOKEN_CAP = 1500          # tokens returned to the caller, at the CHARS_PER_TOKEN the server assumes
TA_CLIP_RESULT, TA_CLIP_INPUT = 1200, 600
TA_MAX_TRANSCRIPT_BYTES = 200_000_000
TA_MAX_TASKS = 20
TA_LANE_GROUP = 64


def _ta_scrub(text: str) -> str:
    for p in TA_SECRET_PATTERNS:
        text = p.sub("[REDACTED]", text)
    return text


def _ta_norm(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _ta_key(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


def _ta_clip(s: str, n: int) -> str:
    return s if len(s) <= n else s[:n] + f"...[clipped {len(s) - n} chars]"


def _ta_render_turns(path: str) -> list[str]:
    """Render a Claude Code transcript (jsonl) as one text block per user or assistant turn (as inkling-lane-batching/transcript-map/prep.py)."""
    turns: list[str] = []
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            try:
                rec = json.loads(line)
            except json.JSONDecodeError:
                continue
            role = rec.get("type")
            if role not in ("user", "assistant"):
                continue
            msg = rec.get("message", {})
            c = msg.get("content") if isinstance(msg, dict) else None
            parts: list[str] = []
            if isinstance(c, str):
                parts.append(c)
            elif isinstance(c, list):
                for b in c:
                    if not isinstance(b, dict):
                        continue
                    t = b.get("type")
                    if t == "text":
                        parts.append(b.get("text", ""))
                    elif t == "tool_use":
                        parts.append(f"[tool_use {b.get('name')}] " + _ta_clip(json.dumps(b.get("input", {}), ensure_ascii=False), TA_CLIP_INPUT))
                    elif t == "tool_result":
                        r = b.get("content")
                        r = r if isinstance(r, str) else json.dumps(r, ensure_ascii=False)
                        parts.append("[tool_result] " + _ta_clip(r, TA_CLIP_RESULT))
            text = "\n".join(p for p in parts if p).strip()
            if text:
                turns.append(f"### turn {len(turns)} ({role})\n{_ta_scrub(text)}\n")
    return turns


def _ta_sections(blocks: list[str], chunk_tokens: int) -> list[dict]:
    """Cut blocks (whole turns or whole source chunks) into sections of about chunk_tokens, never inside a block."""
    limit = int(chunk_tokens * CHARS_PER_TOKEN)
    out, cur, size, first = [], [], 0, 0
    for i, b in enumerate(blocks):
        if cur and size + len(b) > limit:
            out.append({"id": len(out), "first": first, "last": i - 1, "text": "".join(cur)})
            cur, size, first = [], 0, i
        cur.append(b)
        size += len(b)
    if cur:
        out.append({"id": len(out), "first": first, "last": len(blocks) - 1, "text": "".join(cur)})
    return out


def _ta_map_system(tasks: list[str]) -> str:
    return ("You read one section of a coding-session transcript and answer tasks about THIS SECTION ONLY.\n"
            "For each task below output exactly one JSON object per line, no other text, no code fences:\n"
            '{"q":"<id>","answer":"<short answer>","quote":"<verbatim text copied from the section, at most 200 characters>"}\n'
            'If the section does not contain what the task asks for, output {"q":"<id>","answer":"NOT IN THIS SECTION","quote":""}.\n'
            "Never guess. The quote must be copied exactly from the section as one contiguous stretch: do not use '...' or '…' to skip text.\n\nTasks:\n"
            + "\n".join(f"t{i + 1}: {t}" for i, t in enumerate(tasks)))


def _ta_quote_ok(quote: str, section_text: str) -> bool:
    """A quote is verbatim if it occurs in the section; if the model elided text with '...' or '…', every fragment must
    occur verbatim and in order (the small model abbreviates long tool output even when told not to)."""
    parts = [p.strip() for p in re.split(r"\.\.\.|…", quote) if p.strip()]
    if not parts or max(len(p) for p in parts) < 8:
        return False
    pos = 0
    for p in parts:
        if len(p) < 3:
            continue
        i = section_text.find(p, pos)
        if i < 0:
            return False
        pos = i + len(p)
    return True


TA_VERIFY_SYSTEM = "You check whether a quote gives a fact a task needs. Reply with exactly one word: YES or NO."


def _ta_verify_prompt(task: str, answer: str, quote: str) -> str:
    # Worded for tasks that need several facts each: the quote has to supply one of them, not answer the whole task.
    # (The first wording, "state what the task asks for", said NO to 9 of 10 correct items in the pilot session.)
    return (f"Task: {task}\nCandidate fact: {answer}\nQuote from the transcript: {quote}\n\n"
            "Does the quote, as written, state a specific fact that this task needs (a value, decision, name or event, not just the same topic), "
            "as it stood at the moment the task is about? A related number, an estimate in place of a measurement, or a different occasion counts as NO. Reply YES or NO.")


def _ta_run_groups(prompts: list[str], sp: dict, system: str, tally: dict) -> list[dict]:
    """run_engine in groups of at most TA_LANE_GROUP prompts; sums the engine counters into tally."""
    rows: list[dict] = []
    for g in range(0, len(prompts), TA_LANE_GROUP):
        part = prompts[g:g + TA_LANE_GROUP]
        r, _s, meta = run_engine(part, sp, system=system, lanes=len(part))
        for x in r:
            x = dict(x)
            x["i"] = g + x["i"]
            rows.append(x)
        tally["engine_calls"] += 1
        tally["wall_s"] += meta.get("wall_s") or 0
        tally["prompt_tokens"] += meta.get("prompt_tokens") or 0
        tally["gen_tokens"] += meta.get("gen_tokens") or 0
        if meta.get("warnings"):
            tally["warnings"] = sorted(set(tally.get("warnings", []) + meta["warnings"]))
    return rows


def _ta_cap_summary(tasks_out: list[dict], paths: dict, stats: dict) -> dict:
    """Return the summary dict, shrunk until it fits TA_SUMMARY_TOKEN_CAP tokens."""
    def build(per_task: int, quote_chars: int) -> dict:
        t = []
        for e in tasks_out:
            cands = []
            for c in e["candidates"][:per_task]:
                c = dict(c)
                c["quote"] = c["quote"][:quote_chars]
                cands.append(c)
            t.append({"task": e["task"], "candidates": cands})
        return {"tasks": t, "files": paths, "stats": stats}
    s: dict = {}
    for per_task, quote_chars in ((3, 200), (3, 120), (2, 120), (2, 80), (1, 80), (1, 40)):
        s = build(per_task, quote_chars)
        if len(json.dumps(s, ensure_ascii=False)) / CHARS_PER_TOKEN <= TA_SUMMARY_TOKEN_CAP:
            return s
    return s


def ask_sections(sections: list[dict], tasks: list[str], *, thinking: str = "off", verify: bool = True,
                 out_dir: str | None = None, deadline_s: float = 900.0) -> tuple[dict, list[dict]]:
    """Map every section with every task, keep verbatim quotes, pre-screen with Inkling, rank, write files, return (capped summary, items)."""
    sp = _sampling({"thinking": thinking, "deadline_s": deadline_s})
    tally: dict[str, Any] = {"engine_calls": 0, "wall_s": 0.0, "prompt_tokens": 0, "gen_tokens": 0}
    system = _ta_map_system(tasks)
    prompts = [f"SECTION {s['id']} (turns {s['first']}-{s['last']}):\n{s['text']}\n\nAnswer every task now." for s in sections]
    rows = _ta_run_groups(prompts, sp, system, tally)
    items: list[dict] = []
    not_in = unverified = truncated = 0
    norm_sections = [_ta_norm(s["text"]) for s in sections]
    for r in rows:
        if r.get("finish") not in (None, "stop"):
            truncated += 1
        for line in (r.get("content") or "").splitlines():
            line = line.strip().strip("`")
            if not line.startswith("{"):
                continue
            try:
                o = json.loads(line)
            except json.JSONDecodeError:
                continue
            qid = str(o.get("q", "")) if isinstance(o, dict) else ""
            if not re.fullmatch(r"t\d+", qid) or not 1 <= int(qid[1:]) <= len(tasks):
                continue
            ans, quote = str(o.get("answer", "")).strip(), _ta_norm(str(o.get("quote", "")))
            if not ans or "NOT IN THIS SECTION" in ans.upper():
                not_in += 1
                continue
            sec = sections[r["i"]]
            ok = _ta_quote_ok(quote, norm_sections[r["i"]])
            unverified += 0 if ok else 1
            items.append({"task": int(qid[1:]) - 1, "section": sec["id"], "turns": [sec["first"], sec["last"]],
                          "answer": ans[:300], "quote": quote[:200], "quote_ok": ok, "verdict": None})
    good = [it for it in items if it["quote_ok"]]
    if verify and good:
        keyof = lambda it: (it["task"], _ta_key(it["answer"]), _ta_norm(it["quote"]))
        uniq: dict[tuple, dict] = {}
        for it in good:
            uniq.setdefault(keyof(it), it)
        keys = list(uniq)
        vsp = _sampling({"thinking": thinking, "max_tokens": 16 if thinking == "off" else 4000, "deadline_s": deadline_s, "temperature": 0.7})
        vprompts = [_ta_verify_prompt(tasks[k[0]], uniq[k]["answer"], uniq[k]["quote"]) for k in keys]
        vrows = _ta_run_groups(vprompts, vsp, TA_VERIFY_SYSTEM, tally)
        verdict: dict[tuple, str] = {}
        for r in vrows:
            txt = (r.get("content") or "").strip().upper()
            verdict[keys[r["i"]]] = "YES" if txt.startswith("YES") else "NO" if txt.startswith("NO") else "NONE"
        for it in good:
            it["verdict"] = verdict.get(keyof(it), "NONE")
    tasks_out = []
    for ti, task in enumerate(tasks):
        groups: dict[str, list[dict]] = {}
        for it in good:
            if it["task"] == ti:
                groups.setdefault(_ta_key(it["answer"]), []).append(it)
        cands = []
        for its in groups.values():
            yes = [i for i in its if i["verdict"] == "YES"]
            best = max(yes or its, key=lambda i: i["section"])          # later statements supersede earlier ones
            cands.append({"answer": best["answer"], "quote": best["quote"], "section": best["section"], "turns": best["turns"],
                          "verdict": "YES" if yes else (best["verdict"] or "NOT CHECKED"),
                          "support": len({i["section"] for i in its})})
        cands.sort(key=lambda c: (c["verdict"] == "YES", c["support"], c["section"]), reverse=True)
        tasks_out.append({"task": task, "candidates": cands[:3]})
    stats = {"sections": len(sections), "items": len(items), "not_in_section": not_in, "dropped_unverified_quote": unverified,
             "truncated_lanes": truncated, "thinking": thinking, "verify": verify,
             **{k: (round(v, 1) if isinstance(v, float) else v) for k, v in tally.items()}}
    paths: dict[str, str] = {}
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
        paths = {"items": os.path.join(out_dir, "items.jsonl"), "summary": os.path.join(out_dir, "summary.json")}
        with open(paths["items"], "w", encoding="utf-8") as f:
            for it in items:
                f.write(json.dumps(it, ensure_ascii=False) + "\n")
    summary = _ta_cap_summary(tasks_out, paths, stats)
    if out_dir:
        with open(paths["summary"], "w", encoding="utf-8") as f:
            json.dump({"full": tasks_out, "returned": summary}, f, ensure_ascii=False, indent=1)
    return summary, items


def _ta_resolve_transcript(arg: str) -> str:
    ws = _workspace()
    if arg == "current":
        proj = os.path.join(os.path.expanduser("~"), ".claude", "projects", ws.replace("/", "-").replace(".", "-"))
        files = sorted(glob.glob(os.path.join(proj, "*.jsonl")), key=os.path.getmtime)
        if not files:
            raise ToolInputError(f"no transcript under {proj}")
        return files[-1]
    path = os.path.realpath(os.path.join(ws, arg))
    if path != ws and not path.startswith(ws + os.sep):
        raise ToolInputError("transcript must be inside the workspace, or be \"current\"")
    if not os.path.isfile(path):
        raise ToolInputError(f"no such file: {arg}")
    if os.path.getsize(path) > TA_MAX_TRANSCRIPT_BYTES:
        raise ToolInputError("transcript is too large")
    return path


def transcript_ask(args: dict) -> tuple[Any, dict]:
    path = _ta_resolve_transcript(_str(args, "transcript", 1000, required=True) or "")
    tasks = args.get("tasks")
    if tasks is None and args.get("tasks_file"):
        raw = _read_workspace_file(_str(args, "tasks_file", 1000) or "")
        try:
            tasks = json.loads(raw)
        except json.JSONDecodeError:
            tasks = [l.strip() for l in raw.splitlines() if l.strip()]
    if not isinstance(tasks, list) or not tasks or not all(isinstance(t, str) and t.strip() for t in tasks):
        raise ToolInputError("give tasks (a list of strings) or tasks_file")
    if len(tasks) > TA_MAX_TASKS:
        raise ToolInputError(f"at most {TA_MAX_TASKS} tasks per call")
    chunk_tokens = _int(args, "chunk_tokens", 6000, 1000, 20000)
    thinking = args.get("thinking", "off")
    if thinking not in ("off", "low"):
        raise ToolInputError("thinking must be off or low")
    ws = _workspace()
    out_dir = os.path.realpath(os.path.join(ws, _str(args, "out_dir", 1000) or
                                            os.path.join(".inkling-out", "transcript_ask", time.strftime("%Y%m%d-%H%M%S"))))
    if not (out_dir == ws or out_dir.startswith(ws + os.sep)):
        raise ToolInputError("out_dir must be inside the workspace")
    sections = _ta_sections(_ta_render_turns(path), chunk_tokens)
    if not sections:
        raise ToolInputError("the transcript has no user or assistant text")
    summary, _items = ask_sections(sections, [t.strip() for t in tasks], thinking=thinking, verify=bool(args.get("verify", True)), out_dir=out_dir)
    return summary, {"sections": len(sections), "note": "candidates are unverified model output; open files.items for every item"}


TOOLS = [
    {
        "name": "batch_map",
        "description": (
            "Run N independent prompts through the local Inkling 2 Mini, one lane each, and return one result per prompt "
            "in order. Raises total throughput (hundreds of tok/s across lanes) for classify/extract/summarise-style "
            "work over many items; each answer is no faster than a single call, and long prompts are prefill-bound "
            "(about 3.5-4k tok/s in total). Thinking is off by default. Output is unverified."),
        "inputSchema": {"type": "object", "additionalProperties": False, "required": ["prompts"], "properties": {
            "prompts": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": MAX_PROMPTS,
                        "description": "Independent user prompts."},
            "system": {"type": "string", "description": "Optional system prompt shared by every prompt."},
            "max_tokens": {"type": "integer", "default": DEFAULT_MAX_TOKENS, "description": (
                f"Per-prompt cap, 1..{MAX_TOKENS_CAP}. Default {DEFAULT_MAX_TOKENS} with thinking off, "
                f"{DEFAULT_MAX_TOKENS_THINKING} with thinking on (reasoning tokens count against the cap and "
                f"typically run 800-2,900 on code tasks; a lane that hits the cap while reasoning returns no answer).")},
            "thinking": {"type": "string", "enum": list(THINKING), "default": "off"},
            "temperature": {"type": "number", "default": 1.0, "description": "In (0, 2]; greedy is refused (it loops)."},
            "top_p": {"type": "number", "default": 0.95}, "top_k": {"type": "integer", "default": 64, "description": "1..64."},
            "seed": {"type": "integer", "description": "Optional. Results also depend on lane layout."},
            "lanes": {"type": "integer", "description": f"Concurrent lanes, 1..{MAX_LANES}. Default min(prompts, 16); lowered automatically to fit GPU memory."},
            "include_reasoning": {"type": "boolean", "default": False},
            "max_output_chars": {"type": "integer", "default": 6000},
            "deadline_s": {"type": "number", "default": DEFAULT_DEADLINE_S, "description": (
                f"Wall-clock limit, up to {MAX_DEADLINE_S:g}. Default {DEFAULT_DEADLINE_S:g} with thinking off, "
                f"{DEFAULT_DEADLINE_THINKING_S:g} with thinking on.")}}},
    },
    {
        "name": "batch_samples",
        "description": (
            "Draw N samples of ONE prompt in lanes from a single shared prefill (self-consistency, majority vote, "
            "pass@n). With answer_regex (one capture group) or tally=true (looks for a final `ANSWER: x` line) it also "
            "returns the vote counts and the majority answer. Cheaper than N separate calls because the prompt is "
            "prefilled once. Output is unverified; agreement between samples is not correctness."),
        "inputSchema": {"type": "object", "additionalProperties": False, "required": ["prompt"], "properties": {
            "prompt": {"type": "string"}, "system": {"type": "string"},
            "n": {"type": "integer", "default": 8, "description": f"Samples, 2..{MAX_LANES}."},
            "answer_regex": {"type": "string", "description": "Python regex; group 1 (or the whole match) is the answer; the last match wins."},
            "tally": {"type": "boolean", "default": False, "description": "Tally the final `ANSWER:` lines."},
            "max_tokens": {"type": "integer", "default": DEFAULT_MAX_TOKENS, "description": (
                f"Per-sample cap. Default {DEFAULT_MAX_TOKENS} with thinking off, {DEFAULT_MAX_TOKENS_THINKING} with thinking on.")},
            "thinking": {"type": "string", "enum": list(THINKING), "default": "off"},
            "temperature": {"type": "number", "default": 1.0}, "top_p": {"type": "number", "default": 0.95},
            "top_k": {"type": "integer", "default": 64}, "seed": {"type": "integer"},
            "include_reasoning": {"type": "boolean", "default": False},
            "max_output_chars": {"type": "integer", "default": 6000},
            "deadline_s": {"type": "number", "default": DEFAULT_DEADLINE_S, "description": (
                f"Default {DEFAULT_DEADLINE_S:g} with thinking off, {DEFAULT_DEADLINE_THINKING_S:g} with thinking on.")}}},
    },
    {
        "name": "batch_split_ask",
        "description": (
            "EXPERIMENTAL. Answer a question about a long text by splitting it into shards, extracting the relevant facts "
            "from each shard in parallel lanes (round 1, no answering), then answering from the pooled facts with a "
            "vote across lanes (round 2). Based on the 'forward the facts, not the conclusions' result from the "
            "Recursive Collective Intelligence paper. NOT shown to beat reading the whole text in one lane, and it does "
            "not shorten prefill; use it to test, not as a default. Give `text` or a workspace `file`."),
        "inputSchema": {"type": "object", "additionalProperties": False, "required": ["question"], "properties": {
            "question": {"type": "string"}, "text": {"type": "string"},
            "file": {"type": "string", "description": "Path inside the workspace (secret-named and binary files are refused)."},
            "shards": {"type": "integer", "default": 4, "description": "2..16 paragraph-aligned shards."},
            "answers": {"type": "integer", "default": 4, "description": f"Round-2 lanes that vote, 1..{MAX_LANES}."},
            "fact_tokens": {"type": "integer", "default": 400, "description": "Round-1 cap per shard."},
            "max_tokens": {"type": "integer", "default": DEFAULT_MAX_TOKENS_THINKING, "description": "Round-2 cap per answer (reasoning counts against it)."},
            "thinking": {"type": "string", "enum": list(THINKING), "default": "low", "description": "Round 2 only; round 1 is always off."},
            "temperature": {"type": "number", "default": 1.0}, "top_p": {"type": "number", "default": 0.95},
            "top_k": {"type": "integer", "default": 64}, "seed": {"type": "integer"},
            "max_output_chars": {"type": "integer", "default": 6000}, "deadline_s": {"type": "number", "default": DEFAULT_DEADLINE_S, "description": "Per round."}}},
    },
    {
        "name": "transcript_ask",
        "description": (
            "Ask tasks about a long Claude Code session transcript by PATH, without reading it yourself. The transcript is cut into "
            "sections of about chunk_tokens, one local lane reads each section for every task and answers with a verbatim quote, quotes "
            "that are not verbatim are dropped, a second lane per item pre-screens YES/NO whether the quote answers the task as asked, "
            "and candidates are ranked (YES first, then how many sections agree, then the latest). Returns at most 3 candidates per task "
            "within about 1,500 tokens, plus the paths of items.jsonl (every item) and summary.json. Candidates are model output; a quote "
            "can be real and answer a different question, so open files.items when the summary is not enough. Needs the GPU for minutes on a long transcript."),
        "inputSchema": {"type": "object", "additionalProperties": False, "required": ["transcript"], "properties": {
            "transcript": {"type": "string", "description": "Path inside the workspace, or \"current\" for the newest transcript of this working directory."},
            "tasks": {"type": "array", "items": {"type": "string"}, "minItems": 1, "maxItems": TA_MAX_TASKS},
            "tasks_file": {"type": "string", "description": "Workspace path of a JSON list or one task per line, instead of tasks."},
            "chunk_tokens": {"type": "integer", "default": 6000, "description": "Section size, 1000..20000."},
            "thinking": {"type": "string", "enum": ["off", "low"], "default": "off"},
            "verify": {"type": "boolean", "default": True},
            "out_dir": {"type": "string", "description": "Workspace folder for items.jsonl and summary.json (default .inkling-out/transcript_ask/<time>)."}}},
    },
    {
        "name": "batch_status",
        "description": "Engine binary, model, patch support, power state (Low Power Mode refuses runs) and other GPU-heavy processes. Read-only.",
        "inputSchema": {"type": "object", "additionalProperties": False, "properties": {}},
    },
]

HANDLERS = {"batch_map": batch_map, "batch_samples": batch_samples, "batch_split_ask": batch_split_ask, "batch_status": batch_status,
            "transcript_ask": transcript_ask}


def _text_result(blocks: list[str], is_error: bool = False) -> dict:
    out: dict[str, Any] = {"content": [{"type": "text", "text": b} for b in blocks]}
    if is_error:
        out["isError"] = True
    return out


def call_tool(name: str, args: dict, progress_token: Any = None) -> dict:
    handler = HANDLERS.get(name)
    if handler is None:
        return _text_result([f"unknown tool: {name}"], True)
    if name != "batch_status":
        PROGRESS.begin(name, progress_token)
    ok = False
    try:
        result, meta = handler(args)
        ok = True
        blocks = [json.dumps(result, ensure_ascii=False, indent=1 if name == "batch_status" else None,
                             separators=None if name == "batch_status" else (",", ":"))]
        if meta:
            meta = dict(meta, caveat=CAVEAT)
            blocks.append(json.dumps(meta, ensure_ascii=False, separators=(",", ":")))
        return _text_result(blocks)
    except ToolInputError as e:
        return _text_result([f"invalid input: {e}"], True)
    except BackendError as e:
        return _text_result([str(e)], True)
    finally:
        if name != "batch_status":
            PROGRESS.finish(ok)


def _dispatch(method: str, params: dict) -> dict:
    if method == "initialize":
        requested = params.get("protocolVersion")
        version = requested if requested in SUPPORTED_PROTOCOLS else SUPPORTED_PROTOCOLS[-1]
        return {
            "protocolVersion": version,
            "capabilities": {"tools": {}},
            "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            "instructions": (
                "Local lane-batched Inkling 2 Mini (erisinky on this Mac). Use it for many independent items or many "
                "samples of one prompt: total throughput rises with lanes, but each answer is not faster and prefill is "
                "serial. Output is unverified. It shares the GPU with other local model processes."),
        }
    if method == "ping":
        return {}
    if method == "tools/list":
        return {"tools": TOOLS}
    if method == "tools/call":
        args = params.get("arguments") or {}
        if not isinstance(args, dict):
            return _text_result(["arguments must be an object"], True)
        meta = params.get("_meta")
        token = meta.get("progressToken") if isinstance(meta, dict) else None
        return call_tool(str(params.get("name")), args, token)
    raise LookupError(method)


def _write(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def main() -> None:
    _log(f"starting; engine {_bin()}")
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            _write({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "parse error"}})
            continue
        if not isinstance(msg, dict) or "method" not in msg or msg.get("id") is None:
            continue
        try:
            _write({"jsonrpc": "2.0", "id": msg["id"], "result": _dispatch(msg["method"], msg.get("params") or {})})
        except LookupError:
            _write({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32601, "message": f"method not found: {msg['method']}"}})
        except Exception as e:  # keep the server alive on unexpected errors
            _log(f"internal error: {e!r}")
            _write({"jsonrpc": "2.0", "id": msg["id"], "error": {"code": -32603, "message": f"internal error: {e}"}})


if __name__ == "__main__":
    main()
