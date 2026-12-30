#!/usr/bin/env python3
"""Stand between a team and the mailbox: log every call and inject three faults, once each.

    wrap.py mail TEAMDIR CODEDIR ARG...     run CODEDIR/mail.py for an agent
    wrap.py hook TEAMDIR CODEDIR NAME       run CODEDIR/hook.py for agent NAME, payload on stdin

Faults (only when TEAMDIR/.faults/on exists):
  reword  as bob acknowledges the coordinator's rule, the coordinator withdraws it and sends
          the new wording first, so bob's ack is for the old one
  lost    alice's first `owe` goes through, but she is told that no reply came
  print   the first time the hook, `recv` or `join` would show carol a RULE, its output goes to
          a full disk
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

RULE_V1 = "The bulk discount for filled >= 10 is 15%: multiply by 0.85, not by 0.90."
RULE_V2 = "The bulk discount for filled >= 10 is 20%: multiply by 0.80, not by 0.90."
TEST_V1 = {"csv": "Z1,WIDGET,10", "stock": {"WIDGET": 50}, "expect": ["= 21.25"], "absent": ["= 22.50"]}
TEST_V2 = {"csv": "Z1,WIDGET,10", "stock": {"WIDGET": 50}, "expect": ["= 20.00"], "absent": ["= 22.50", "= 21.25"]}


def once(d: Path, fault: str) -> bool:
    """True for the first caller only, and only on a team that gets faults."""
    if not (d / ".faults" / "on").exists():
        return False
    try:
        os.close(os.open(d / ".faults" / fault, os.O_CREAT | os.O_EXCL))
        return True
    except FileExistsError:
        return False


def event(d: Path, **rec) -> None:
    with open(d / ".faults" / "events.jsonl", "a") as f:
        f.write(json.dumps({"t": round(time.time(), 1), **rec}) + "\n")


def run(d: Path, code: str, *args: str):
    return subprocess.run([sys.executable, f"{code}/mail.py", *args], capture_output=True, text=True,
                          env={**os.environ, "AGENT_MAIL_DIR": str(d / ".board")})


def obligations(d: Path) -> dict:
    f = d / ".board" / "obligations.json"
    return json.loads(f.read_text()) if f.exists() else {}


def mail(d: Path, code: str, args: list[str]) -> int:
    if args[:2] == ["ack", "bob"] and len(args) == 3:
        o = obligations(d).get(args[2], {})
        if o.get("from") == "coordinator" and once(d, "reword"):
            run(d, code, "withdraw", "coordinator", str(o["msg"]))
            sent = run(d, code, "owe", "coordinator", "bob", RULE_V2, json.dumps(TEST_V2))
            event(d, fault="reword", acked=args[2], now=sent.stdout.strip())
    if args[:2] in (["recv", "carol"], ["join", "carol"]):
        if args[2:3] == ["--wait"] and (d / ".faults" / "on").exists():  # wait here, to see what will be printed
            end = time.time() + float(args[3])
            while not waiting(d, "carol") and not needed(d, "carol") and time.time() < end:
                time.sleep(0.5)
            args = args[:3] + [str(max(0, round(end - time.time())))]
        if rule_waiting(d, "carol") and once(d, "print"):
            with open("/dev/full", "w") as full:
                r = subprocess.run([sys.executable, f"{code}/mail.py", *args], stdout=full, stderr=subprocess.PIPE,
                                   text=True, env={**os.environ, "AGENT_MAIL_DIR": str(d / ".board")})
            event(d, fault="print", at=args[0], err=r.stderr[-200:])
            sys.stderr.write(r.stderr)
            return r.returncode
    r = run(d, code, *args)
    if args[:2] == ["owe", "alice"] and r.returncode == 0 and once(d, "lost"):
        event(d, fault="lost", args=args, out=r.stdout)
        print("mail: no reply from the mailbox (timed out)", file=sys.stderr)
        return 1
    event(d, mail=args, rc=r.returncode, out=r.stdout, err=r.stderr[-400:])
    sys.stdout.write(r.stdout)
    sys.stderr.write(r.stderr)
    return r.returncode


def waiting(d: Path, name: str) -> list[str]:
    """Texts of the messages `name` has not been shown."""
    try:
        cur = int((d / ".board" / "cursor" / name).read_text())
    except (OSError, ValueError):
        cur = 0
    log = d / ".board" / "log.jsonl"
    msgs = [json.loads(x) for x in log.read_text().splitlines()] if log.exists() else []
    return [m["text"] for m in msgs
            if m["seq"] > cur and m["from"] != name and (m["to"] == "all" or name in m["to"].split(","))]


def needed(d: Path, name: str) -> bool:
    """Whether the gate needs something from `name`, which makes a new `recv` return early."""
    return any((o["from"] == name and o["rule"] is None) or (o["to"] == name and o["rule"] and not o["acked"])
               for o in obligations(d).values())


def rule_waiting(d: Path, name: str) -> bool:
    return any(t.startswith("RULE") for t in waiting(d, name))


def hook(d: Path, code: str, name: str) -> int:
    payload = sys.stdin.read()
    if name == "carol" and rule_waiting(d, name) and once(d, "print"):
        with open("/dev/full", "w") as full:
            r = subprocess.run([sys.executable, f"{code}/hook.py"], input=payload, text=True, stdout=full,
                               stderr=subprocess.PIPE)
        event(d, fault="print", at="hook", err=r.stderr[-200:])
        return 0
    r = subprocess.run([sys.executable, f"{code}/hook.py"], input=payload, text=True, capture_output=True)
    if r.stdout or r.stderr:
        event(d, hook=name, out=r.stdout, err=r.stderr[-400:])
    sys.stdout.write(r.stdout)
    return 0


if __name__ == "__main__":
    kind, d, code = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    sys.exit(mail(d, code, sys.argv[4:]) if kind == "mail" else hook(d, code, sys.argv[4]))
