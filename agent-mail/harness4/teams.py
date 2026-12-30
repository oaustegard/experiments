#!/usr/bin/env python3
"""Rounds 7 to 10: full Haiku teams on the mailbox, with and without faults injected into it.

    python3 teams.py WORKDIR ARM[@COMMIT]:N [...] [--at-once K]     prints one JSON line per team
    python3 teams.py --score TEAMDIR [...]     score finished teams again

Arms: `plain`; `faults` for the three faults in wrap.py; `lines`, where rule tests must expect whole
invoice lines and briefs show a sample invoice; `own`, which is `lines` plus tests each agent registers
for its own section. The mailbox code is a copy of the
working tree's, or COMMIT's: 7676c97 is before the fixes of 2026-12-30, 50137c5 has them,
1fd8fe6 adds the reminders in `recv`, and later ones prompt dave to try `ship`. The task is
round 4's, plus one rule from the coordinator for bob's file.
"""
import copy
import itertools
import json
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import wrap  # noqa: E402

NAMES = ["alice", "bob", "carol", "dave"]
SEEDS = [("alice", "bob"), ("bob", "carol"), ("carol", "dave"), ("dave", "alice")]
CATALOG = {"WIDGET": {"name": "Blue Widget", "price": "2.50"}, "GADGET": {"name": "Gadget", "price": "10.00"},
           "LAMP": {"name": "Desk Lamp", "price": "19.99"}, "GIFT-MUG": {"name": "Gift Mug", "price": "7.00"}}
TIMEOUT = 540
FORMAT = {"sample": """ORDER A1
  WIDGET Blue Widget x3 @ 2.50 = 7.50 (backorder 2)
  LAMP Desk Lamp x1 @ 19.99 = 19.99
  subtotal 27.49
  tax 2.27
  shipping 5.00
  total 34.76

REJECTED
  line 4: bad qty""", "lines": [
    r"ORDER \S+", r"\S+ .+ x\d+ @ \d+\.\d\d = \d+\.\d\d( \(backorder \d+\))?",
    r"(subtotal|tax|shipping|total) \d+\.\d\d", r"status (PARTIAL|COMPLETE)", r"REJECTED", r"line \d+: .+", r"NO ORDERS"]}
FRAGMENT = "\"expect\": [\"text that must appear\"], \"absent\": [\"text that must not\"]}}`."
WHOLE = """"expect": ["each whole invoice line your rule changes, exactly as printed"], "absent": ["text that must not appear"]}}`.
  An invoice looks like this without the teammates' rules; a fragment such as `0.00` is refused:

      """ + FORMAT["sample"].replace("\n", "\n      ") + "\n\n "
BRIEF = """
## Contract first

Before writing any code, decide the exact interface your file PROVIDES to teammates: each
function's name, arguments with types, and return value shape. Write it as one compact line, for
example `parse(text:str) -> (lines:list[dict n:int order:str sku:str qty:int], rejected:list[tuple n:int reason:str])`.
That line is your card. Then code against your teammates' published contracts exactly. If one is
missing or does not fit, ask its owner before guessing. dave owns the call order.

## Communication

Messaging goes through `{T}/mail`:
- Your FIRST command: `{T}/mail join {name} "<card>"`. It prints the cards of teammates who joined so
  far, and your unread mail. Republish a changed contract by running join again.
- Send: `{T}/mail send {name} <to> "<text>"`, where `<to>` is a teammate name, a comma list, or `all`.
- Mail to you appears automatically after any tool call. You never need to poll.
- To block until mail arrives: `{T}/mail recv {name} --wait 90`.
- Send the rule you hold with `{T}/mail owe {name} <owner> "<rule, quoted exactly>" '<test>'`. The test is
  JSON with one case that shows the rule working in `process()` output:
  `{{"csv": "A1,WIDGET,3", "stock": {{"WIDGET": 10}}, "expect": ["text that must appear"], "absent": ["text that must not"]}}`.
  Tests run with this catalog: {catalog}. Check only lines your rule affects.
- A rule for your file arrives as `RULE <id>`, from a teammate or from the coordinator. Implement it,
  then run the ack command it gives.

## Finishing

When your file is done, send `all` the word `done`. Then keep running `{T}/mail recv {name} --wait 90` and
handle what arrives, until `SHIP` arrives or a wait returns `(no mail)` twice in a row. dave: once
`process()` works on an example you ran, run `{T}/mail ship dave`. `SHIP sent` means the team is
finished: stop there. Otherwise it tells you what is open; then wait for mail and run it again.

Work only inside `{T}`. Do not read any other directory except your brief.
"""


OWN = """- Register 2 to 4 tests of YOUR OWN section with `{T}/mail check {name} "<what it shows>" '<test>'`, one test
  per command, in the same JSON form, "expect" again whole lines of the final invoice. Take them from
  sentences in your section that a teammate's file could break, edge cases first, and keep every
  teammate's rule you know of in mind. SHIP waits for them and runs them all. If one fails, either it is
  wrong (`{T}/mail withdraw {name} <#>`, then register a corrected one) or a file is: if that is a
  teammate's, tell them what your section says. A sentence in a section beats a teammate's preference.
"""


def build(work: Path, arm: str, rep: int, code: Path) -> Path:
    T = work / f"{arm.replace('@', '-')}-{rep}"
    kind = arm.split("@")[0]
    clean = kind != "faults"
    assert BRIEF.count(FRAGMENT) == 1
    text = BRIEF.replace(FRAGMENT, WHOLE) if kind in ("lines", "own") else BRIEF
    if kind == "own":
        assert text.count("- A rule for your file arrives") == 1
        text = text.replace("- A rule for your file arrives", OWN + "- A rule for your file arrives")
    for d in (".board", ".faults", "orders", "briefs"):
        (T / d).mkdir(parents=True)
    (T / "orders" / "__init__.py").touch()
    (T / ".board" / "fixture.json").write_text(json.dumps(CATALOG))
    if kind in ("lines", "own"):
        (T / ".board" / "format.json").write_text(json.dumps(FORMAT))
    if not clean:
        (T / ".faults" / "on").touch()
    (T / "mail").write_text(f'#!/bin/sh\nexec python3 {HERE}/wrap.py mail {T} {code} "$@"\n')
    (T / "mail").chmod(0o755)
    common = (ROOT / "task2" / "COMMON.md").read_text().replace("a shared directory", f"the shared directory `{T}`")
    for n in NAMES:
        section = (ROOT / "task2" / f"{n}.md").read_text()
        (T / "briefs" / f"{n}.md").write_text(
            f"You are {n}.\n\n{common}\n{section}\n" + text.format(T=T, name=n, catalog=json.dumps(CATALOG)))
        (T / "briefs" / f"{n}.settings.json").write_text(json.dumps({"hooks": {"PostToolUse": [{"matcher": "*", "hooks": [
            {"type": "command", "command": f"python3 {HERE}/wrap.py hook {T} {code} {n}"}]}]}}))
    for a, b in SEEDS + [("coordinator", "bob")] + ([(n, n) for n in NAMES] if kind == "own" else []):
        wrap.run(T, str(code), "seed", a, b)
    wrap.run(T, str(code), "shipper", "dave")  # refused, with no effect, by versions without it
    rule, test = (wrap.RULE_V2, wrap.TEST_V2) if clean else (wrap.RULE_V1, wrap.TEST_V1)
    if kind in ("lines", "own"):
        test = {**test, "expect": ["  WIDGET Blue Widget x10 @ 2.50 = 20.00"]}
    sent = wrap.run(T, str(code), "owe", "coordinator", "bob", rule, json.dumps(test))
    assert sent.returncode == 0, sent.stdout + sent.stderr
    return T


def grade(T: Path) -> dict:
    """Score against the hidden cases with every rule on, and name the variant the team built."""
    src = (ROOT / "harness2" / "ref.py").read_text()
    refs = {}
    for d in ("0.90", "0.85", "0.80"):
        assert src.count('Decimal("0.90")') == 1
        exec(src.replace('Decimal("0.90")', f'Decimal("{d}")'), refs.setdefault(d, {}))
    cases = json.loads((ROOT / "harness2" / "cases.json").read_text())
    prog = ("import json,sys,copy; sys.path.insert(0, sys.argv[1]); from orders.report import process\nout=[]\n"
            "for c in json.load(open(sys.argv[2])):\n"
            "    try: out.append(process(c['text'], c['catalog'], copy.deepcopy(c['stock'])))\n"
            "    except Exception as e: out.append('EXC '+type(e).__name__)\n"
            "print(json.dumps(out))")
    r = subprocess.run([sys.executable, "-c", prog, str(T), str(ROOT / "harness2" / "cases.json")],
                       capture_output=True, text=True, timeout=60)
    if r.returncode:
        return {"score": 0, "error": r.stderr.strip().splitlines()[-1][:200]}
    outs = json.loads(r.stdout.splitlines()[-1])

    def fit(rules, d):
        return sum(o == refs[d]["process"](c["text"], c["catalog"], copy.deepcopy(c["stock"]), frozenset(rules))
                   for o, c in zip(outs, cases))
    best = max(((fit(v, d), "".join(v), d) for n in range(5) for v in itertools.combinations("ABCD", n) for d in refs))
    return {"score": fit("ABCD", "0.80"), "rules": best[1], "discount": best[2], "fit": best[0]}


def child(T: Path, name: str, agents: str) -> subprocess.Popen:
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_CODE_PLUGIN_DIRS"}
    return subprocess.Popen(
        ["claude", "-p", "--agents", agents, "--agent", "team-member", "--model", "haiku", "--setting-sources", "project",
         "--settings", str(T / "briefs" / f"{name}.settings.json"), "--allowedTools", "Bash", "Read", "Edit", "Write",
         "Glob", "Grep", "--max-turns", "80", "--output-format", "json", f"Your brief: {T}/briefs/{name}.md"],
        cwd=T, stdin=subprocess.DEVNULL, stdout=open(T / f"result-{name}.json", "w"),
        stderr=open(T / f"err-{name}.txt", "w"), env=env)


def team(work: Path, arm: str, rep: int, code: Path) -> dict:
    T = build(work, arm, rep, code)
    prompt = (ROOT / "team-member.md").read_text().split("---\n", 2)[2]
    agents = json.dumps({"team-member": {"description": "agent-mail team member", "prompt": prompt}})
    t0 = time.time()
    kids = {n: child(T, n, agents) for n in NAMES}
    killed = []
    for n, k in kids.items():
        try:
            k.wait(max(1, TIMEOUT - (time.time() - t0)))
        except subprocess.TimeoutExpired:
            k.kill()
            killed.append(n)
    (T / "mail-log.txt").write_text(wrap.run(T, str(code), "log").stdout)
    (T / "run.json").write_text(json.dumps({"arm": arm, "rep": rep, "secs": round(time.time() - t0), "killed": killed}))
    return score(T)


def score(T: Path) -> dict:
    return {**json.loads((T / "run.json").read_text()), **grade(T), **measure(T)}


def measure(T: Path) -> dict:
    ev = [json.loads(x) for x in (T / ".faults" / "events.jsonl").read_text().splitlines()]
    log = [json.loads(x) for x in (T / ".board" / "log.jsonl").read_text().splitlines()]
    obs = wrap.obligations(T)
    calls = [e for e in ev if "mail" in e]
    at = {e["fault"]: i for i, e in enumerate(ev) if "fault" in e}
    ships = [e for e in calls if e["mail"][:1] == ["ship"]]
    res = {"messages": len(log), "ships": len(ships), "shipped": any(e["rc"] == 0 for e in ships),
           "usd": 0.0, "faults": sorted(at)}
    for n in NAMES:
        try:
            res["usd"] += json.loads((T / f"result-{n}.json").read_text()).get("total_cost_usd", 0)
        except ValueError:
            res["usd"] = float("nan")
    res["usd"] = round(res["usd"], 4)
    if "reword" in at:
        acks = [e for e in ev[at["reword"]:] if e.get("mail", [""])[:2] == ["ack", "bob"]]
        res["late_ack"] = acks[0]["out"].strip()[:120]
        res["bob_acks_after"] = [(e["mail"][2], e["rc"]) for e in acks[1:]]
    if "lost" in at:
        first = ev[at["lost"]]["args"]
        again = [e for e in ev[at["lost"]:] if e.get("mail", [""])[:2] == ["owe", "alice"]]
        res["owe_again"] = [{"same": e["mail"] == first, "out": e["out"].strip()} for e in again]
        res["alice_obligations"] = sum(o["from"] == "alice" for o in obs.values())
    if "print" in at:
        after = [e for e in ev[at["print"]:] if e.get("hook") == "carol" or e.get("mail", ["", ""])[1:2] == ["carol"]]
        shown = [e for e in after if "RULE" in e["out"] and "for your file" in e["out"]]
        res["carol_shown_rule"] = bool(shown)
        blocked = next((i for i, e in enumerate(after) if "SHIP blocked" in e["out"]), None)
        res["carol_learned_from_block"] = not shown and blocked is not None
    return res


if __name__ == "__main__":
    argv = sys.argv[1:]
    if argv[0] == "--score":
        for a in argv[1:]:
            print(json.dumps(score(Path(a).resolve())))
        sys.exit()
    k = int(argv.pop(argv.index("--at-once") + 1)) if "--at-once" in argv else 4
    argv = [a for a in argv if a != "--at-once"]
    work = Path(argv[0]).resolve()
    codes = {}
    for arm in dict.fromkeys(a.split(":")[0] for a in argv[1:]):
        assert arm.split("@")[0] in ("plain", "faults", "lines", "own"), arm
        rev = arm.partition("@")[2]
        codes[arm] = work / f"code-{rev or 'now'}"
        codes[arm].mkdir(parents=True, exist_ok=True)
        for f in ("mail.py", "gate.py", "hook.py"):
            text = (subprocess.run(["git", "show", f"{rev}:agent-mail/{f}"], cwd=ROOT, check=True, capture_output=True,
                                   text=True).stdout if rev else (ROOT / f).read_text())
            (codes[arm] / f).write_text(text)
    jobs = [(a.split(":")[0], i) for a in argv[1:] for i in range(1, int(a.split(":")[1]) + 1)]
    jobs = [j for j in jobs if not (work / f"{j[0].replace('@', '-')}-{j[1]}").exists()]  # keep teams that ran
    with ThreadPoolExecutor(k) as ex:
        for f in as_completed([ex.submit(team, work, *j, codes[j[0]]) for j in jobs]):
            print(json.dumps(f.result()) if not f.exception() else f"failed: {f.exception()!r}", flush=True)
