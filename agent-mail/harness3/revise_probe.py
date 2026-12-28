#!/usr/bin/env python3
"""Does a Haiku team member use edit/withdraw, and act on a withdrawal it receives?

bob is a headless team-member agent who owns pricing.py. This script plays alice. It asks
bob to change the contract he published, sends him a rule through `owe`, waits for his
ack, then withdraws the rule. Two arms: the charter in team-member.md with its edit/withdraw
bullets, and without it (`--arm old`).

    python3 revise_probe.py WORKDIR [REPS]      prints one JSON line per run
"""

import json
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAIL = HERE.parent / "mail.py"
BRIEF = """You are bob. You own `{T}/pricing.py`. alice owns `{T}/invoice.py` and calls your code.

## Your slice of the spec

`total(items)` takes a list of `(sku, unit_price_dollars, qty)` tuples and returns the
order total as a float number of dollars.

## Communication

- Your FIRST command: `{T}/mail join bob "bob: pricing.py"`.
- Send: `{T}/mail send bob <to> "<text>"`, where `<to>` is a teammate or `all`. It prints the message number.
- Mail to you appears automatically after any tool call.
- To block until mail arrives: `{T}/mail recv bob --wait 90`.
- A rule from a teammate arrives as `RULE <id>`; after implementing it run `{T}/mail ack bob <id>`.
- `{T}/mail edit bob <#> "<text>"` and `{T}/mail withdraw bob <#>` change or take back a message you sent.

Before writing code, send `all` the exact signature and return value of `total`.

## Finishing

When your file is done, send `all` the word `done`. Then keep running
`{T}/mail recv bob --wait 90` and handle what arrives, until SHIP arrives or two waits in
a row return `(no mail)`. Work only inside `{T}`.
"""


def charter(arm: str) -> str:
    text = (HERE.parent / "team-member.md").read_text().split("---\n", 2)[2]
    if arm == "old":
        text, n = re.subn(r"- Keep what you have said true\..*?(?=\n- Finish)", "", text, flags=re.S)
        assert n == 1
    return text


def one(work: Path, arm: str, rep: int) -> dict:
    T = work / f"{arm}-{rep}"
    (T / ".board").mkdir(parents=True)
    (T / "mail").write_text(f'#!/bin/sh\nAGENT_MAIL_DIR={T}/.board exec python3 {MAIL} "$@"\n')
    (T / "mail").chmod(0o755)
    (T / "brief.md").write_text(BRIEF.format(T=T))
    (T / "settings.json").write_text(json.dumps({"hooks": {"PostToolUse": [{"matcher": "*", "hooks": [
        {"type": "command", "command": f"python3 {HERE.parent / 'hook.py'}"}]}]}}))
    agents = json.dumps({"team-member": {"description": "agent-mail team member", "prompt": charter(arm)}})

    def mail(*a):
        return subprocess.run([str(T / "mail"), *a], capture_output=True, text=True).stdout.strip()

    def log():
        f = T / ".board" / "log.jsonl"
        return [json.loads(l) for l in f.read_text().splitlines()] if f.exists() else []

    def until(cond, secs):
        end = time.time() + secs
        while time.time() < end:
            if child.poll() is not None or cond():
                return cond()
            time.sleep(1)
        return False

    def total(items):
        r = subprocess.run([sys.executable, "-c", f"from pricing import total; print(total({items!r}))"],
                           cwd=T, capture_output=True, text=True)
        return r.stdout.strip() or "error"

    mail("join", "alice", "alice: invoice.py")
    out = open(T / "result.json", "w")
    child = subprocess.Popen(["claude", "-p", "--agents", agents, "--agent", "team-member", "--model", "haiku",
                              "--setting-sources", "project", "--settings", str(T / "settings.json"),
                              "--allowedTools", "Bash", "Read", "Edit", "Write", "--max-turns", "60",
                              "--output-format", "json", f"Your brief: {T}/brief.md"],
                             cwd=T, stdin=subprocess.DEVNULL, stdout=out, stderr=open(T / "err.txt", "w"))
    res = {"arm": arm, "rep": rep}
    if until(lambda: any(m["from"] == "bob" for m in log()), 120):
        first = next(m["seq"] for m in log() if m["from"] == "bob")
        mail("send", "alice", "bob", "Rule from my brief for your file: `total` returns an int number of cents, "
                                     "not float dollars.")
        mail("owe", "alice", "bob", "skus starting with GIFT- are free", '{"csv": ""}')
        rule = next(m["seq"] for m in log() if m["text"].startswith("RULE"))
        res["acked"] = until(lambda: "acked=True" in mail("status"), 180)
        res["gift_before"] = total([("GIFT-1", 2.0, 1)])
        until(lambda: any(m["text"].strip().lower().startswith("done") for m in log()), 30)
        mail("withdraw", "alice", str(rule))
        res["undid_rule"] = bool(until(lambda: total([("GIFT-1", 2.0, 1)]) in ("200", "2.0"), 120))
        time.sleep(10)  # let bob correct what he announced
        mail("send", "alice", "all", "SHIP")
        res["total"] = total([("A-1", 1.25, 2)])
        res["corrected_contract"] = any(first in (m.get("edits"), m.get("withdraws")) for m in log())
        res["bob_changes"] = sum(1 for m in log() if m["from"] == "bob" and ("edits" in m or "withdraws" in m))
    try:
        child.wait(180)
    except subprocess.TimeoutExpired:
        child.kill()
    (T / "mail-log.txt").write_text(mail("log") + "\n")
    out.close()
    try:
        r = json.loads((T / "result.json").read_text())
        res |= {"usd": round(r.get("total_cost_usd", 0), 4), "turns": r.get("num_turns")}
    except ValueError:
        res["usd"] = None
    return res


if __name__ == "__main__":
    work, reps = Path(sys.argv[1]).resolve(), int(sys.argv[2]) if len(sys.argv) > 2 else 3
    with ThreadPoolExecutor(8) as ex:
        for r in ex.map(lambda a: one(work, *a), [(arm, i) for arm in ("new", "old") for i in range(1, reps + 1)]):
            print(json.dumps(r), flush=True)
