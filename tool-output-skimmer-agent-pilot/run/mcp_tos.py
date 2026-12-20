"""Minimal MCP stdio server: one tool, `run`, with a per-arm output policy.

ARM=uncapped  full output
ARM=cap       first TOS_BUDGET characters, then a truncation note (head-only flat cap)
ARM=skim      if over budget, keep the highest-scoring lines (skimmer, ONNX int8) in original order until the budget
"""
import json, os, subprocess, sys, time
from pathlib import Path

SKIMMER = Path(__file__).resolve().parents[2] / "tool-output-skimmer"

ARM = os.environ["ARM"]
ARM_DIR = os.environ["ARM_DIR"]
LOG = os.environ["TOS_LOG"]
BUDGET = int(os.environ.get("TOS_BUDGET", "7000"))
TOOL = {"name": "run",
        "description": "Run a shell command in the repository directory. Returns combined stdout and stderr with the exit code.",
        "inputSchema": {"type": "object", "properties": {"command": {"type": "string"}}, "required": ["command"]}}
_skim = None


def skim_model():
    global _skim
    if _skim is None:
        sys.path.insert(0, str(SKIMMER / "run"))
        from skim import load
        _skim = load(str(SKIMMER / "out/models/skimmer-17m/model_int8.onnx"))   # run/fetch_models.sh
    return _skim


def skim_out(cmd, raw):
    sess, tok = skim_model()                            # puts tool-output-skimmer/run on sys.path
    from skim import score
    lines = raw.split("\n")
    sc = score(sess, tok, cmd, lines)
    body = [i for i in range(len(lines) - 1)]          # the last line (exit code) is always kept
    keep, used = set([len(lines) - 1]), len(lines[-1])
    for i in sorted(body, key=lambda i: -sc[i]):
        if not lines[i].strip():
            continue
        cost = len(lines[i]) + 1 + 28                    # + one "[... N lines hidden ...]" marker it may open
        if used + cost > BUDGET:
            continue
        keep.add(i); used += cost
    out, hidden = [], 0
    for i, l in enumerate(lines):
        if i in keep:
            if hidden:
                out.append(f"[... {hidden} lines hidden ...]"); hidden = 0
            out.append(l)
        else:
            hidden += 1
    if hidden:
        out.append(f"[... {hidden} lines hidden ...]")
    return "\n".join(out)


def call(cmd):
    env = {k: v for k, v in os.environ.items() if k not in ("ARM", "ARM_DIR", "TOS_LOG", "TOS_BUDGET")}  # arm stays hidden
    p = subprocess.run(["bash", "-lc", cmd], cwd=ARM_DIR, env=env, capture_output=True, text=True, timeout=300)
    raw = (p.stdout or "") + (p.stderr or "") + f"\n[exit code {p.returncode}]"
    if ARM == "uncapped" or len(raw) <= BUDGET:
        out = raw
    elif ARM == "cap":
        out = raw[:BUDGET] + f"\n[output truncated: {len(raw) - BUDGET} more characters]"
    elif ARM == "skim":
        out = skim_out(cmd, raw)
    else:
        raise SystemExit(f"unknown arm {ARM}")
    with open(LOG, "a") as f:
        f.write(json.dumps({"ts": time.time(), "cmd": cmd[:200], "raw_chars": len(raw), "out_chars": len(out)}) + "\n")
    return out


def send(obj):
    sys.stdout.write(json.dumps(obj) + "\n"); sys.stdout.flush()


for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    msg = json.loads(line)
    if "id" not in msg:
        continue                                         # notifications get no reply
    m, rid = msg.get("method"), msg["id"]
    if m == "initialize":
        send({"jsonrpc": "2.0", "id": rid, "result": {"protocolVersion": msg["params"].get("protocolVersion", "2024-11-05"),
              "capabilities": {"tools": {}}, "serverInfo": {"name": "tos", "version": "0.1"}}})
    elif m == "tools/list":
        send({"jsonrpc": "2.0", "id": rid, "result": {"tools": [TOOL]}})
    elif m == "tools/call":
        if msg["params"]["name"] != "run":
            send({"jsonrpc": "2.0", "id": rid, "error": {"code": -32602, "message": "unknown tool"}})
        else:
            text = call(msg["params"]["arguments"]["command"])
            send({"jsonrpc": "2.0", "id": rid, "result": {"content": [{"type": "text", "text": text}], "isError": False}})
    elif m == "ping":
        send({"jsonrpc": "2.0", "id": rid, "result": {}})
    else:
        send({"jsonrpc": "2.0", "id": rid, "error": {"code": -32601, "message": f"unsupported {m}"}})
