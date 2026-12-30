"""Handoff obligations and the SHIP gate for an agent-mail board.

The coordinator seeds the obligations it created when it split the spec
(`seed FROM TO`). A holder discharges one with `owe`, which sends the rule and
attaches one test case. The owner answers with `ack` after implementing it.
`ship` sends SHIP only when every obligation is relayed, acknowledged, and its
test passes against the team's current tree; otherwise it tells each
responsible agent what is still open. A holder can withdraw a rule. If the
coordinator seeded it, the obligation goes back to "not relayed" and still blocks
SHIP until the holder sends the rule again, so withdraw first and then send the
corrected rule; otherwise it no longer counts. The corrected rule goes out under a
new number (o1, then o1.2), so an ack of the old wording is refused. Sending the
same rule and test again changes nothing.

    obligations.json   {id: {from, to, rule, test, msg, acked, seeded, withdrawn, rev}}
    format.json        optional, written by the coordinator: {sample, lines}, a sample output and one
                       regex per kind of line. With it, "expect" must hold whole output lines
    shipper.json       {name, tried}: who sends SHIP, and the last message number at their last try
                       an entry with from == to is an agent's test of its own section (`mail check`):
                       it has no ack, and `seed NAME NAME` makes SHIP wait for one
    fixture.json       the catalog every test runs against (written by the coordinator)
"""

from __future__ import annotations

import fcntl
import json
import re
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def _locked(b: Path):
    with open(b / ".obligations.lock", "a") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        f = b / "obligations.json"
        obs = json.loads(f.read_text()) if f.exists() else {}
        yield obs
        f.write_text(json.dumps(obs, indent=1))


def seed(b: Path, holder: str, owner: str) -> str:
    with _locked(b) as obs:
        oid = f"o{len(obs) + 1}"
        obs[oid] = {"from": holder, "to": owner, "rule": None, "test": None, "msg": None, "acked": False,
                    "seeded": True}
    return oid


def label(oid: str, o: dict) -> str:
    """The number agents see: `o1` for the first wording of a rule, `o1.2` for the second."""
    rev = o.get("rev", 1)
    return oid if rev == 1 else f"{oid}.{rev}"


def _lines(test: dict) -> list[str]:
    return [x.strip() for s in test.get("expect", []) for x in s.splitlines() if x.strip()]


def fragment(b: Path, test: dict) -> str | None:
    """Why a test is refused: a fragment like "0.00" also matches a line that breaks the rule."""
    f = b / "format.json"
    if not f.exists():
        return None
    fmt = json.loads(f.read_text())
    lines = _lines(test)
    bad = [x for x in lines if not any(re.fullmatch(p, x) for p in fmt["lines"])]
    if lines and not bad:
        return None
    what = f"not a whole output line: {bad}" if bad else "\"expect\" is empty"
    return (f"not sent, {what}. Put in \"expect\" each complete line your rule changes, exactly as process() "
            f"must print it. Sample output, without your rule:\n{fmt['sample']}")


def owe(b: Path, send, holder: str, owner: str, rule: str, test: dict) -> tuple[str, bool]:
    """Record (or discharge a seeded) obligation and send the rule.

    Returns (the rule's number, True), or (its number, False) when this rule and test are
    already in force and nothing was sent.
    """
    with _locked(b) as obs:
        for k, o in obs.items():
            if not o.get("withdrawn") and [o["from"], o["to"], o["rule"], o["test"]] == [holder, owner, rule, test]:
                return label(k, o), False
        oid = next((k for k, o in obs.items() if o["from"] == holder and o["to"] == owner and o["rule"] is None), None)
        oid = oid or f"o{len(obs) + 1}"
        rev = obs.get(oid, {}).get("rev", 1)
        num = label(oid, {"rev": rev})
        own = holder == owner
        msg = send(holder, owner, f"CHECK {num} of my own section: {rule}  |  test: {json.dumps(test)}" if own else
                                  f"RULE {num} for your file: {rule}  |  test: {json.dumps(test)}  |  "
                                  f"implement it, then run: mail ack {owner} {num}")
        obs[oid] = {"from": holder, "to": owner, "rule": rule, "test": test, "msg": msg, "acked": own,
                    "seeded": oid in obs, "rev": rev}  # only a seeded entry exists before its rule
    return num, True


def set_shipper(b: Path, name: str, tried: int = -1) -> None:
    (b / "shipper.json").write_text(json.dumps({"name": name, "tried": tried}))


def ship_tried(b: Path, name: str, last: int) -> None:
    f = b / "shipper.json"
    if f.exists() and json.loads(f.read_text())["name"] == name:
        set_shipper(b, name, last)


def ship_due(b: Path, name: str, last: int) -> list[str]:
    """Tell the agent who sends SHIP to try, unless nothing was sent since its last try. A try is what
    tells teammates what is open, so it must come before they stop waiting."""
    f = b / "shipper.json"
    s = json.loads(f.read_text()) if f.exists() else {}
    if s.get("name") != name or s["tried"] >= last:
        return []
    return [f"You send SHIP. If your file is done, run now: mail ship {name}  |  if something is open, it tells "
            f"the teammate responsible, who stops waiting if you do not try"]


def todo(b: Path, name: str) -> list[str]:
    """What the gate still needs from `name`: rules it holds and has not sent, rules it was sent and
    has not acknowledged. Each line gives the command that settles it."""
    if not (b / "obligations.json").exists():
        return []
    with _locked(b) as obs:
        mine = [(label(k, o), o) for k, o in obs.items() if not o.get("withdrawn")]
    return [f"SHIP is waiting for you, {num}: you have not registered a test of your own section; "
            f"use: mail check {name} \"<what it shows>\" '<test json>'"
            for num, o in mine if o["from"] == o["to"] == name and o["rule"] is None] + [
            f"SHIP is waiting for you, {num}: you hold a rule for {o['to']}'s file and have not sent it; "
            f"use: mail owe {name} {o['to']} \"<rule>\" '<test json>'"
            for num, o in mine if o["from"] == name != o["to"] and o["rule"] is None] + [
            f"SHIP is waiting for you, {num}: {o['from']}'s rule for your file is not acknowledged: {o['rule']}  |  "
            f"test: {json.dumps(o['test'])}  |  implement it, then run: mail ack {name} {num}"
            for num, o in mine if o["to"] == name and o["rule"] is not None and not o["acked"]]


def rule_of(b: Path, seq: int) -> str | None:
    """The obligation whose rule was sent as message #seq, if any."""
    if not (b / "obligations.json").exists():
        return None
    with _locked(b) as obs:
        return next((k for k, o in obs.items() if o["msg"] == seq and not o.get("withdrawn")), None)


def withdraw(b: Path, oid: str) -> None:
    with _locked(b) as obs:
        o = obs[oid]
        other = next((x for x in obs.values() if x is not o and x["rule"] is not None and not x.get("withdrawn")
                      and not x.get("seeded") and (x["from"], x["to"]) == (o["from"], o["to"])), None)
        if o.get("seeded") and other:  # the corrected rule was sent before the old one was withdrawn
            other["seeded"], o["seeded"], o["withdrawn"] = True, False, True
        elif o.get("seeded"):
            o.update(rule=None, test=None, msg=None, acked=False, rev=o.get("rev", 1) + 1)
        else:
            o["withdrawn"] = True  # kept, because ids are numbered by count


def ack(b: Path, owner: str, num: str) -> str | None:
    """Record that `owner` implemented rule `num`; returns the reason when refused."""
    oid = num.partition(".")[0]
    with _locked(b) as obs:
        o = obs.get(oid)
        if o is None or o["to"] != owner:
            return f"no obligation {num} addressed to {owner}"
        if o.get("withdrawn") or o["rule"] is None:
            return f"{num} has no rule to acknowledge: {o['from']} withdrew it or has not sent it"
        if num != label(oid, o):
            return f"{num} is not the current wording. {o['from']}'s rule is now {label(oid, o)}: {o['rule']}"
        o["acked"] = True
    return None


def run_test(tree: Path, catalog: dict, test: dict, whole_lines: bool = False) -> str | None:
    """None when the owner's tree prints what the test expects; else the reason."""
    code = ("import json,sys; sys.path.insert(0, sys.argv[1]); from orders.report import process; "
            "t=json.loads(sys.argv[2]); print(process(t['csv'], json.loads(sys.argv[3]), t.get('stock', {})))")
    try:
        r = subprocess.run([sys.executable, "-c", code, str(tree), json.dumps(test), json.dumps(catalog)],
                           capture_output=True, text=True, timeout=30)
    except subprocess.TimeoutExpired:
        return "test timed out"
    if r.returncode != 0:
        return "process() raised: " + (r.stderr.strip().splitlines() or ["?"])[-1]
    out = r.stdout
    if whole_lines:
        printed = {x.strip() for x in out.splitlines()}
        missing = [x for x in _lines(test) if x not in printed]
    else:
        missing = [s for s in test.get("expect", []) if s not in out]
    present = [s for s in test.get("absent", []) if s in out]
    if missing or present:
        return f"expected {missing} absent {present}; got: {out[:300]!r}"
    return None


def ship(b: Path, send, name: str) -> list[str]:
    """Send SHIP and return [] when every obligation holds; else notify owners and return the problems."""
    tree = b.parent
    fx = b / "fixture.json"
    catalog = json.loads(fx.read_text()) if fx.exists() else {}
    with _locked(b) as obs:
        snapshot = json.loads(json.dumps(obs))
    problems = []
    for oid, o in snapshot.items():
        if o.get("withdrawn"):
            continue
        num = label(oid, o)
        if o["rule"] is None and o["from"] == o["to"]:
            problems.append((o["from"], f"{num}: you have not registered a test of your own section; "
                                        f"use: mail check {o['from']} \"<what it shows>\" '<test json>'"))
        elif o["rule"] is None:
            problems.append((o["from"], f"{num}: you hold a rule for {o['to']}'s file and have not sent it; "
                                        f"use: mail owe {o['from']} {o['to']} \"<rule>\" '<test json>'"))
        elif not o["acked"]:
            problems.append((o["to"], f"{num}: rule from {o['from']} not acknowledged: {o['rule']}"))
        else:
            why = run_test(tree, catalog, o["test"], (b / "format.json").exists())
            if why and o["from"] == o["to"]:
                problems.append((o["to"], f"{num}: {o['to']}'s own test ({o['rule']}) fails: {why}  |  if the test is "
                                          f"wrong, withdraw #{o['msg']} and register a corrected one; if your file is "
                                          f"right, tell the teammate whose file breaks it"))
            elif why:
                problems.append((o["to"], f"{num}: test for {o['from']}'s rule fails: {why}"))
    for who, text in problems:
        send(name, who, "SHIP blocked: " + text)
    if not problems:
        send(name, "all", "SHIP")
    return [f"{who}: {text}" for who, text in problems]


def status(b: Path) -> list[str]:
    with _locked(b) as obs:
        return [f"{label(k, o)} {o['from']}->{o['to']} relayed={o['rule'] is not None} acked={o['acked']} "
                f"{'withdrawn ' if o.get('withdrawn') else ''}rule={o['rule']!r}" for k, o in obs.items()]
