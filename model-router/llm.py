"""Headless `claude -p` calls: one process per call, cost recorded, a failure returns None."""
import json, os, subprocess

BASE = ["claude", "-p", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--output-format", "json",
        "--disable-slash-commands", "--setting-sources", ""]


def call(prompt: str, model: str, system: str | None = None, effort: str = "low", timeout: int = 600):
    """(text or None, cost in USD or None, seconds)."""
    import time
    cmd = BASE + ["--model", model, "--effort", effort]
    if system:
        cmd += ["--system-prompt", system]
    env = {k: v for k, v in os.environ.items() if not k.startswith("CLAUDE_CODE_EFFORT")}
    env["FORCE_PROMPT_CACHING_5M"] = "1"
    t0 = time.time()
    try:
        r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=timeout, env=env, cwd="/tmp")
        d = json.loads(r.stdout)
    except (subprocess.TimeoutExpired, ValueError, OSError):
        return None, None, time.time() - t0
    if d.get("is_error"):
        return None, d.get("total_cost_usd"), time.time() - t0
    return d.get("result"), d.get("total_cost_usd"), time.time() - t0


def parse_array(text):
    """The JSON array in a reply, or None."""
    if not text:
        return None
    a, b = text.find("["), text.rfind("]")
    if a < 0 or b < a:
        return None
    try:
        v = json.loads(text[a:b + 1])
    except ValueError:
        return None
    return v if isinstance(v, list) else None
