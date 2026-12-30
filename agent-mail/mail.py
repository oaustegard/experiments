#!/usr/bin/env python3
"""Agent mailbox: one append-only log, per-reader cursors, a roster of cards.

Peers in a swarm address each other by name. The board is a directory:

    roster.jsonl   one card per agent: {"name", "card", "ts"}
    log.jsonl      every message: {"seq", "from", "to", "text", "ts"}; an edit or withdrawal is a
                   further record with "edits": SEQ or "withdraws": SEQ, applied when mail is read
    cursor/<name>  last seq that <name> has seen, moved only after the mail was printed
    bind/<agent_id>  name bound to a Claude Code agent_id (written by hook.py)

Commands (board dir from $AGENT_MAIL_DIR, else ~/.claude/agent-mail/ACTIVE):

    mail.py join NAME "CARD"          register; prints the roster and any unread mail
    mail.py send FROM TO "TEXT"       TO is a name, a comma list, or "all"
    mail.py recv NAME [--wait SECS]   print unread mail; --wait blocks until some arrives. With no
                                       mail, it prints what the gate still needs from NAME, and
                                       then waits 10 s at most
    mail.py edit NAME SEQ "TEXT"      replace the text of message #SEQ, which NAME sent
    mail.py withdraw NAME SEQ         take back message #SEQ, which NAME sent
    mail.py roster                    print every card
    mail.py log                       dump the whole log (for the orchestrator)

A teammate who has not read #SEQ yet gets only the new text, or nothing if it was
withdrawn. One who has read it gets an "EDITED #SEQ" or "WITHDRAWN #SEQ" line.

Handoff gate (gate.py). Withdrawing a rule sent with `owe` cancels it in the gate too;
a rule cannot be edited, because its test and its ack belong to the old wording:

    mail.py owe FROM TO "RULE" 'TEST'  send a rule for TO's file with one test case,
                                       TEST = {"csv": ..., "stock": {...}, "expect": [...], "absent": [...]}
                                       (sending the same rule and test again changes nothing;
                                       if the board has a format.json, "expect" takes whole output
                                       lines and anything less is refused)
    mail.py check NAME "WHAT" 'TEST'   register a test of NAME's own section; SHIP runs it too
    mail.py ack NAME ID               confirm you implemented obligation ID; refused if the rule was
                                       reworded since, because the new wording has a new ID
    mail.py ship NAME                 send SHIP only if every obligation is relayed, acked and passing
    mail.py shipper NAME              (coordinator) name the agent who sends SHIP; `recv` then tells it
                                       to try when no mail comes for 10 s
    mail.py status                    list obligations
    mail.py seed FROM TO              (coordinator) register an obligation it created

Output is one line per item, "[#seq from>to] text", so a reader pays for the
message and nothing else.
"""

from __future__ import annotations

import fcntl
import json
import os
import sys
import time
from pathlib import Path

TODO_WAIT_S = 10  # how long `recv --wait` blocks for an agent the gate is waiting for
ACTIVE = Path.home() / ".claude" / "agent-mail" / "ACTIVE"


def board() -> Path | None:
    d = os.environ.get("AGENT_MAIL_DIR")
    if not d and ACTIVE.exists():
        d = ACTIVE.read_text().strip()
    return Path(d) if d else None


def _append(path: Path, rec: dict) -> dict:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        if "seq" in rec:
            f.seek(0)
            rec["seq"] = sum(1 for _ in f) + 1
        f.write(json.dumps(rec) + "\n")
    return rec


def _read(path: Path) -> list[dict]:
    try:
        return [json.loads(l) for l in path.read_text().splitlines() if l.strip()]
    except OSError:
        return []


def roster(b: Path) -> list[dict]:
    latest: dict[str, dict] = {}
    for r in _read(b / "roster.jsonl"):
        latest[r["name"]] = r
    return list(latest.values())


def fmt(m: dict) -> str:
    text = m["text"]
    if "edits" in m:
        text = f"EDITED #{m['edits']}, now: {text}"
    elif "withdraws" in m:
        text = f"WITHDRAWN #{m['withdraws']}, was: {text if len(text) <= 80 else text[:77] + '...'}"
    return f"[#{m['seq']} {m['from']}>{m['to']}] {text}"


def _target(m: dict) -> int | None:
    """The seq of the message an edit or withdrawal applies to; None for an ordinary message."""
    return m.get("edits", m.get("withdraws"))


def _cursor(b: Path, name: str) -> int:
    try:
        return int((b / "cursor" / name).read_text())
    except (OSError, ValueError):
        return 0


def mark_read(b: Path, name: str, upto: int) -> None:
    """Record that `name` was shown everything up to `upto`. Call it after the mail is out:
    a failure in between then shows the mail twice instead of losing it."""
    (b / "cursor").mkdir(parents=True, exist_ok=True)
    (b / "cursor" / name).write_text(str(max(_cursor(b, name), upto)))


def unread(b: Path, name: str) -> tuple[list[dict], int]:
    """Mail `name` has not seen, with edits and withdrawals applied, and the seq to pass to
    mark_read once it has been printed.

    Only the last change to a message counts. If the message itself is still unread, it is
    returned with its current text, or left out if withdrawn. If it was read before, the
    change is returned in its place.
    """
    cur = _cursor(b, name)
    log = _read(b / "log.jsonl")  # read once: mail that lands after this stays unread
    change = {_target(m): m for m in log if _target(m) is not None}
    msgs = []
    for m in log:
        if m["seq"] <= cur or m["from"] == name or not (m["to"] == "all" or name in m["to"].split(",")):
            continue
        root = _target(m)
        if root is None:
            last = change.get(m["seq"])
            if last is None:
                msgs.append(m)
            elif "edits" in last:
                msgs.append({**m, "text": last["text"]})
        elif root <= cur and change[root] is m:
            msgs.append(m)
    return msgs, max([cur] + [m["seq"] for m in log])


def revise(b: Path, name: str, ref: str, text: str | None) -> tuple[int | None, str]:
    """Edit (text given) or withdraw (text None) a message `name` sent.

    Returns (the number of the message changed, "") or (None, the reason it was refused).
    """
    import gate

    log = {m["seq"]: m for m in _read(b / "log.jsonl")}
    try:
        seq = int(ref.lstrip("#"))
    except ValueError:
        return None, f"{ref!r} is not a message number"
    m = log.get(seq)
    if m is not None and _target(m) is not None:  # the number of an earlier edit: use the message it edited
        seq = _target(m)
        m = log[seq]
    if m is None:
        return None, f"no message #{seq}"
    if m["from"] != name:
        return None, f"#{seq} was sent by {m['from']}; only the sender can change it"
    changes = [c for c in log.values() if _target(c) == seq]
    if changes and "withdraws" in changes[-1]:
        return None, f"#{seq} is already withdrawn"
    oid = gate.rule_of(b, seq)
    if text is not None and oid:
        return None, f"#{seq} is rule {oid}: withdraw it, then send the new wording and test with owe"
    if m.get("gate") and not oid:
        return None, f"#{seq} was sent by the gate and cannot be changed"
    if text is None and oid:
        gate.withdraw(b, oid)
    rec = {"seq": 0, "from": name, "to": m["to"], "ts": time.time()}
    if text is None:
        rec |= {"text": (changes or [m])[-1]["text"], "withdraws": seq}
    else:
        rec |= {"text": text, "edits": seq}
    _append(b / "log.jsonl", rec)
    return seq, ""


def main(argv: list[str]) -> int:
    b = board()
    if b is None:
        print("mail: no board (set AGENT_MAIL_DIR or ~/.claude/agent-mail/ACTIVE)", file=sys.stderr)
        return 2
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 64
    cmd, args = argv[1], argv[2:]
    if cmd == "join" and len(args) == 2:
        _append(b / "roster.jsonl", {"name": args[0], "card": args[1], "ts": time.time()})
        for r in roster(b):
            if r["name"] != args[0]:
                print(f"{r['name']}: {r['card']}")
        msgs, upto = unread(b, args[0])
        for m in msgs:
            print(fmt(m))
        sys.stdout.flush()
        mark_read(b, args[0], upto)
        return 0
    if cmd == "send" and len(args) == 3:
        m = _append(b / "log.jsonl", {"seq": 0, "from": args[0], "to": args[1], "text": args[2], "ts": time.time()})
        print(f"sent #{m['seq']}")
        return 0
    if cmd == "recv" and args:
        import gate

        wait = float(args[2]) if len(args) == 3 and args[1] == "--wait" else 0.0
        start = time.time()
        while True:
            msgs, upto = unread(b, args[0])
            todo = [] if msgs else gate.todo(b, args[0]) or gate.ship_due(b, args[0], upto)
            if msgs or time.time() >= start + (min(wait, TODO_WAIT_S) if todo else wait):
                break
            time.sleep(1)
        print("\n".join([fmt(m) for m in msgs] or todo) or "(no mail)", flush=True)
        mark_read(b, args[0], upto)
        return 0
    if (cmd == "edit" and len(args) == 3) or (cmd == "withdraw" and len(args) == 2):
        seq, err = revise(b, args[0], args[1], args[2] if cmd == "edit" else None)
        print(err or f"{'edited' if cmd == 'edit' else 'withdrew'} #{seq}")
        return 1 if err else 0
    if cmd == "check" and len(args) == 3:
        cmd, args = "owe", [args[0], *args]
    if cmd in ("owe", "ack", "ship", "status", "seed", "shipper"):
        import gate

        def send(frm, to, text):
            return _append(b / "log.jsonl", {"seq": 0, "from": frm, "to": to, "text": text, "gate": True,
                                              "ts": time.time()})["seq"]
        if cmd == "owe" and len(args) == 4:
            try:
                test = json.loads(args[3])
            except ValueError as e:
                print(f"mail owe: TEST is not JSON ({e})", file=sys.stderr)
                return 64
            refused = gate.fragment(b, test)
            if refused:
                print(f"mail owe: {refused}")
                return 1
            num, sent = gate.owe(b, send, args[0], args[1], args[2], test)
            print(f"owed {num}" if sent else f"owed {num} (already sent, nothing changed)")
            return 0
        if cmd == "ack" and len(args) == 2:
            err = gate.ack(b, args[0], args[1])
            if not err:
                send(args[0], "all", f"ack {args[1]}")  # wakes whoever is waiting to ship
            print(err or f"acked {args[1]}")
            return 1 if err else 0
        if cmd == "ship" and len(args) == 1:
            problems = gate.ship(b, send, args[0])
            gate.ship_tried(b, args[0], len(_read(b / "log.jsonl")))
            print("SHIP sent" if not problems else "SHIP blocked:\n" + "\n".join(problems))
            return 1 if problems else 0
        if cmd == "status":
            print("\n".join(gate.status(b)) or "(no obligations)")
            return 0
        if cmd == "shipper" and len(args) == 1:
            gate.set_shipper(b, args[0])
            print(f"{args[0]} sends SHIP")
            return 0
        if cmd == "seed" and len(args) == 2:
            print(gate.seed(b, args[0], args[1]))
            return 0
    if cmd == "roster":
        for r in roster(b):
            print(f"{r['name']}: {r['card']}")
        return 0
    if cmd == "log":
        for m in _read(b / "log.jsonl"):
            print(fmt(m))
        return 0
    print(__doc__, file=sys.stderr)
    return 64


if __name__ == "__main__":
    sys.exit(main(sys.argv))
