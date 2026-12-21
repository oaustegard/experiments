"""One Claude call through a headless `claude -p` child with no mods, settings or built-in tools.

The effort and model a child really ran at are read back from its transcript.
"""
import json
import os
import subprocess
import tempfile
import uuid
from pathlib import Path

CWD = Path(tempfile.gettempdir()) / "haiku55-gaps"
DROP = ("CLAUDE_CODE_SESSION_ID", "CLAUDE_CODE_PLUGIN_DIRS", "REMOTE_SDK_URL", "CLAUDE_CODE_EFFORT_LEVEL")
SYSTEM = "You answer the user's request directly."


def _env(extra: dict | None = None) -> dict:
    return {**{k: v for k, v in os.environ.items() if k not in DROP}, "FORCE_PROMPT_CACHING_5M": "1", **(extra or {})}


def _argv(model: str, effort: str, system: str, sid: str, *more: str) -> list:
    return ["claude", "-p", "--model", model, "--effort", effort, "--tools", "", "--strict-mcp-config",
            "--setting-sources", "", "--disable-slash-commands", "--session-id", sid, "--system-prompt", system, *more]


def ran_as(sid: str) -> list:
    seen = set()
    for f in (Path.home() / ".claude/projects").glob(f"*/{sid}.jsonl"):
        for line in f.read_text().splitlines():
            rec = json.loads(line)
            if rec.get("type") == "assistant":
                seen.add((rec["message"].get("model"), rec.get("effort")))
    return sorted(map(list, seen), key=str)


def call(model: str, effort: str, user: str, system: str = SYSTEM, tools: dict | None = None) -> dict:
    """tools: {"config": <mcp config>, "allowed": "mcp__x"} gives the child an MCP server."""
    CWD.mkdir(exist_ok=True)
    sid = str(uuid.uuid4())
    more = ["--output-format", "json"]
    if tools:
        more += ["--mcp-config", json.dumps(tools["config"]), "--allowedTools", tools["allowed"]]
    r = subprocess.run(_argv(model, effort, system, sid, *more), input=user, capture_output=True, text=True,
                       env=_env(), cwd=CWD, timeout=600, check=False)
    d = json.loads(r.stdout)
    d = d[-1] if isinstance(d, list) else d
    return {"reply": d.get("result"), "error": d.get("is_error"), "usd": d.get("total_cost_usd"),
            "out_tokens": (d.get("usage") or {}).get("output_tokens"), "ran_as": ran_as(sid)}


def converse(model: str, effort: str, turns: list, system: str) -> dict:
    """A real multi-turn conversation: each user turn is sent after the previous reply ends."""
    CWD.mkdir(exist_ok=True)
    sid = str(uuid.uuid4())
    replies, usd = [], 0.0
    with subprocess.Popen(_argv(model, effort, system, sid, "--input-format", "stream-json", "--output-format",
                                "stream-json", "--verbose"),
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                          env=_env(), cwd=CWD) as p:
        for t in turns:
            p.stdin.write(json.dumps({"type": "user", "message": {"role": "user", "content": t}}) + "\n")
            p.stdin.flush()
            for line in p.stdout:
                d = json.loads(line)
                if d.get("type") == "result":
                    replies.append(d.get("result"))
                    usd = d.get("total_cost_usd") or usd
                    break
        p.stdin.close()
        p.wait(timeout=60)
    return {"reply": replies, "error": len(replies) != len(turns), "usd": usd, "out_tokens": None, "ran_as": ran_as(sid)}
