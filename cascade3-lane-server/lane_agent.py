#!/usr/bin/env python3
"""The agent a lane runs: one `bash` tool, a linear conversation, and the caller's check run for it.

It follows mini-swe-agent (MIT, github.com/SWE-agent/mini-swe-agent), the harness NVIDIA measured
Nemotron-Labs Cascade-3 with: the same tool, observation format and submit command. The prompt is built
by lanes.py. What it adds:

- Thinking. "on" lets a reply think up to the token limit, "off" uses the model's instruct mode, and "auto"
  thinks up to THINK_CAP tokens per reply; a reply still thinking there is dropped and asked again in instruct
  mode, because cutting it short leaves a half-made plan that the model restarts on the next turn.
- The check (PI_LANES_GATE). After a turn that changed files the agent runs it and adds the outcome to the
  tool output, so the model learns at once that it is done or what still fails. Submitting while it fails hands
  the failure back; the same failure twice with no change in between ends the run.

It prints one JSON event per line in the shape lanes.summarize_events reads (pi's event names).
Standard library only: python3 lane_agent.py --thinking auto PROMPT
"""
import argparse
import hashlib
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

URL = os.environ.get("LANE_AGENT_URL", "http://127.0.0.1:8000/v1/chat/completions")
MODEL = os.environ.get("LANE_AGENT_MODEL", "nemotron-cascade-3")
CONTEXT = int(os.environ.get("LANE_AGENT_CONTEXT", "131072"))
THINK_CAP = int(os.environ.get("LANE_AGENT_THINK_CAP", "4096"))
MAX_REPLY = int(os.environ.get("LANE_AGENT_MAX_REPLY", "32768"))
CMD_TIMEOUT = int(os.environ.get("LANE_AGENT_CMD_TIMEOUT", "180"))
GATE_TIMEOUT = 300
SLOW_GATE_S = 30          # a check slower than this runs only when the agent submits
MAX_STEPS = 250
SUBMIT = "COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT"
SYSTEM = "You are a helpful assistant that can interact with a computer shell to solve programming tasks."
BASH = {"type": "function", "function": {
    "name": "bash", "description": "Execute a bash command",
    "parameters": {"type": "object", "required": ["command"], "properties": {
        "command": {"type": "string", "description": "The bash command to execute"}}}}}
NO_CALL = ("Tool call error:\n\n<error>\nNo tool calls found in the response. Every response MUST include at least one "
           "tool call.\n</error>\n\nEvery response needs to use the 'bash' tool at least once to execute commands. If you "
           "have completed your assignment, submit it as the first message describes.")


def emit(type_, **fields):
    print(json.dumps({"type": type_, **fields}), flush=True)


def clip(text, limit=10000):
    """mini-swe-agent's observation rule: long output keeps its head and tail."""
    if len(text) < limit:
        return f"<output>\n{text}</output>"
    half = limit // 2
    return ("<warning>\nThe output of your last command was too long. Use head, tail, sed or a more selective search to "
            f"see less.\n</warning>\n<output_head>\n{text[:half]}\n</output_head>\n<elided_chars>\n{len(text) - limit} "
            f"characters elided\n</elided_chars>\n<output_tail>\n{text[-half:]}\n</output_tail>")


def run(command, timeout):
    """(exit code, or None when it was killed at the timeout; combined output)"""
    env = {k: v for k, v in os.environ.items() if not k.startswith("LANE_AGENT_")}
    p = subprocess.Popen(["bash", "-c", command], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         start_new_session=True, env=env | {"PAGER": "cat", "GIT_PAGER": "cat"})
    try:
        out, _ = p.communicate(timeout=timeout)
        code = p.returncode
    except subprocess.TimeoutExpired:
        try:
            os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        try:
            out, _ = p.communicate(timeout=5)
        except subprocess.TimeoutExpired as e:  # a child in another session still holds the pipe
            out = e.output or b""
        code = None
    return code, out.decode(errors="replace")


def tree():
    """A fingerprint of the working tree, lane commits included; None outside a git repository."""
    code, out = run("git rev-parse HEAD; git status --porcelain -uall; git diff HEAD; "
                    "git ls-files -o --exclude-standard -z | xargs -0 -r sha1sum", 60)
    return None if code is None else hashlib.sha1(out.encode()).hexdigest()


class Gate:
    def __init__(self, command):
        self.command, self.seconds, self.ok, self.out = command, 0.0, None, ""
        self.at = self.failed_before = None
        if command:
            self.check(tree())
            self.failed_before = not self.ok

    def check(self, state):
        t = time.time()
        code, out = run(self.command, GATE_TIMEOUT)
        self.seconds, self.ok, self.at = time.time() - t, code == 0, state
        tail = "\n".join(out.strip().splitlines()[-15:])[-1500:]
        how = f"timed out after {GATE_TIMEOUT} s" if code is None else f"exited with code {code}"
        # a check that says nothing gets its own text back, so the reason can be looked for
        self.out = tail or f"(The check {how} and printed nothing. It is: {self.command})"

    def after_turn(self):
        """What to add to a tool result once files changed; "" when there is nothing new to say."""
        if not self.command or self.seconds > SLOW_GATE_S:
            return ""
        state = tree()
        if state == self.at:
            return ""
        was = self.ok
        self.check(state)
        if self.ok:
            return "" if was else ("\n<acceptance_check>\nPASSED. If every part of the task is done, submit now.\n</acceptance_check>")
        return f"\n<acceptance_check>\nstill fails:\n{self.out}\n</acceptance_check>"


def post(body):
    for attempt in range(5):
        try:
            req = urllib.request.Request(URL, json.dumps(body).encode(), {"Content-Type": "application/json"})
            with urllib.request.urlopen(req, timeout=3600) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors="replace")
            if e.code < 500 and e.code != 429:
                raise RuntimeError(f"the model server answered {e.code}: {text[:500]}") from None
        except OSError as e:
            text = repr(e)
        time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"the model server failed five times: {text[:500]}")


def reasoning(msg):
    return msg.get("reasoning") or msg.get("reasoning_content") or ""


def ask(messages, thinking, used):
    """One reply: (assistant message, finish reason, usage, tokens thrown away)."""
    def once(think, limit):
        limit = max(1024, min(limit, CONTEXT - used - 1024))
        r = post({"model": MODEL, "messages": messages, "tools": [BASH], "max_tokens": limit,
                  "chat_template_kwargs": {"enable_thinking": think, "truncate_history_thinking": False}})
        c = r["choices"][0]
        return c["message"], c["finish_reason"], r.get("usage") or {}

    if thinking == "off":
        return (*once(False, MAX_REPLY), 0)
    if thinking == "on":
        return (*once(True, MAX_REPLY), 0)
    msg, stop, usage = once(True, THINK_CAP)
    if stop != "length":
        return msg, stop, usage, 0
    if (msg.get("content") or "").strip() or msg.get("tool_calls"):  # done thinking, cut while acting: allow it room
        msg, stop, usage2 = once(True, MAX_REPLY)
        return msg, stop, usage2, usage.get("completion_tokens", 0)
    dropped = usage.get("completion_tokens", 0)
    return (*once(False, MAX_REPLY), dropped)


def commands(msg):
    """The bash commands of a reply; None stands for a call that cannot be run."""
    out = []
    for c in msg.get("tool_calls") or []:
        f = c.get("function") or {}
        try:
            args = json.loads(f.get("arguments") or "{}")
        except ValueError:
            args = {}
        cmd = args.get("command") if isinstance(args, dict) and f.get("name") == "bash" else None
        out.append((c.get("id"), cmd if isinstance(cmd, str) else None))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--thinking", choices=["on", "off", "auto"], default="auto")
    ap.add_argument("prompt")
    a = ap.parse_args()
    gate = Gate(os.environ.get("PI_LANES_GATE", ""))
    messages = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": a.prompt}]
    misses, used, refused, last = 0, 0, None, ""
    for _ in range(MAX_STEPS):
        t = time.time()
        msg, stop, usage, dropped = ask(messages, a.thinking, used)
        used = usage.get("total_tokens", used)
        calls = commands(msg)
        text = msg.get("content") or ""
        last = text.strip() or last
        cached = (usage.get("prompt_tokens_details") or {}).get("cached_tokens") or 0
        emit("message_end", message={
            "role": "assistant", "stopReason": {"length": "length", "stop": "stop"}.get(stop, "toolUse"),
            "durationMs": round(1000 * (time.time() - t)), "dropped": dropped,
            "usage": {"input": usage.get("prompt_tokens", 0) - cached, "cacheRead": cached,
                      "output": usage.get("completion_tokens", 0) + dropped},
            "content": [{"type": "thinking", "thinking": reasoning(msg)}, {"type": "text", "text": text}]
            + [{"type": "toolCall", "id": i, "name": "bash", "arguments": {"command": c}} for i, c in calls]})
        # only the fields the chat template reads; the thinking stays in the history, as NVIDIA serves it
        keep = {"role": "assistant", "content": text}
        if reasoning(msg):  # vLLM reads the first name, the model's template the second
            keep["reasoning"] = keep["reasoning_content"] = reasoning(msg)
        if msg.get("tool_calls"):
            keep["tool_calls"] = msg["tool_calls"]
        messages.append(keep)
        if not calls:
            misses += 1
            emit("turn_end")
            if misses >= 5:
                return finish(last, "the model stopped calling tools")
            messages.append({"role": "user", "content": NO_CALL})
            continue
        misses, submitted = 0, None
        results = []
        for i, cmd in calls:
            if cmd is None:
                body, bad = "Tool call error: call the 'bash' tool with one argument, {\"command\": \"...\"}.", True
            else:
                code, out = run(cmd, CMD_TIMEOUT)
                first, _, rest = out.lstrip().partition("\n")
                if code == 0 and first.strip() == SUBMIT:
                    submitted = rest.strip()
                bad = code != 0
                killed = f"<exception>The command was stopped after {CMD_TIMEOUT} s.</exception>\n" if code is None else ""
                body = f"{killed}<returncode>{-1 if code is None else code}</returncode>\n{clip(out)}"
            emit("tool_execution_end", toolCallId=i, toolName="bash", isError=bad, result={"content": [{"type": "text", "text": body}]})
            results.append({"role": "tool", "tool_call_id": i, "content": body})
        if submitted is None:
            results[-1]["content"] += gate.after_turn()
        elif gate.command:
            state = tree()
            if state != gate.at or not gate.ok:
                gate.check(state)
            if not gate.ok:
                if refused == (state, gate.out):
                    emit("turn_end")
                    return finish(submitted or last, "the check fails the same way after two submissions")
                refused = (state, gate.out)
                results[-1]["content"] = ("<acceptance_check>\nNot accepted: the acceptance check fails. Fix the cause in the "
                                          f"code, then submit again.\n{gate.out}\n</acceptance_check>")
                submitted = None
        messages += results
        emit("turn_end")
        if submitted is not None:
            return finish(submitted or last, "", "pass" if gate.command else "none")
        if used > CONTEXT - 12000:
            return finish(last, "the conversation filled the context window")
    return finish(last, f"{MAX_STEPS} steps used")


def finish(summary, problem, result="fail"):
    """The last event carries the RESULT line lanes.parse_result reads."""
    line = " ".join(f"{problem + ': ' if problem else ''}{summary}".split())[:280]
    # a report, or a test lane's summary, gives its own verdict
    own = not problem and result == "none" and re.search(r"RESULT:\s*(pass|fail|none)\b", summary, re.IGNORECASE)
    text = summary if own else f"{summary}\nRESULT: {result} - {line}"
    emit("message_end", message={"role": "assistant", "stopReason": "stop", "usage": {}, "content": [{"type": "text", "text": text}]})
    return 0


if __name__ == "__main__":
    sys.exit(main())
