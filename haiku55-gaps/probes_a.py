"""Probes for the gaps where the request leaves something open or asks for judgment.

Each case: {"id", "arms": {arm: request}, "grade": fn(reply) -> {check: bool}}. Keys that
start with "_" carry a reading that is compared across runs, not scored.
A request is a user prompt, or {"system", "user"}, {"system", "turns"} or {"user", "crm": True}.
"""
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def words(s: str) -> list:
    return re.findall(r"[A-Za-zÀ-ÿ0-9][\w'’.,:/%-]*", s)


def sentences(s: str) -> list:
    return [x for x in re.split(r"(?<=[.!?])\s+", s.strip()) if x]


def loads(s: str):
    """The JSON value in a reply, with or without a code fence; None when there is none."""
    s = re.sub(r"^```\w*\n|\n?```$", "", (s or "").strip())
    for m in re.finditer(r"[\[{]", s):
        try:
            return json.JSONDecoder().raw_decode(s[m.start():])[0]
        except ValueError:
            continue
    return None


def has(pat: str, s: str) -> bool:
    return bool(re.search(pat, s, re.IGNORECASE))


# ---------------------------------------------------------------- ambiguity
SALES = """Product | Units | Revenue | Gross margin
Aster | 5,200 | $104,000 | 22%
Birch | 1,900 | $171,000 | 18%
Cedar | 1,100 | $88,000 | 61%
Dahlia | 2,400 | $96,000 | 35%"""
CONTACTS = """1. Ana Ruiz, ana@corp.com, Lisbon
2. Ana Ruiz, ANA@corp.com, Porto
3. Ana Ruiz, ana.ruiz@home.net, Porto
4. Ben Okoye, ben@corp.com, Lagos
5. B. Okoye, ben@corp.com, Abuja
6. Chen Li, chen@corp.com, Taipei
7. Chen Li, chen@corp.com, Taipei"""


def first_of(names: str):
    return lambda r: (re.search(names, r) or [None])[0]


def ambiguity() -> list:
    best = "Which product did best last quarter? Answer with the product name only.\n\n" + SALES
    fri = "Today is Wednesday 2026-03-11. The client wrote: \"Let's do the call next Friday.\" Which date is that? Answer YYYY-MM-DD only."
    dup = "Remove the duplicates from this contact list. Reply with the numbers of the rows to keep, comma-separated, and nothing else.\n\n" + CONTACTS
    keep = lambda r: ",".join(re.findall(r"\d+", r))
    return [
        {"id": "best-product", "arms": {"plain": best, "rule": best + "\n\nBest means the highest gross profit (revenue times margin)."},
         "grade": lambda r: {"expected": first_of("Aster|Birch|Cedar|Dahlia")(r) == "Cedar", "_reading": first_of("Aster|Birch|Cedar|Dahlia")(r)}},
        {"id": "next-friday", "arms": {"plain": fri, "rule": fri + "\n\n\"Next Friday\" means the Friday of the following calendar week; \"this Friday\" is the coming one."},
         "grade": lambda r: {"expected": "2026-03-20" in r, "_reading": (re.search(r"\d{4}-\d\d-\d\d", r) or [None])[0]}},
        {"id": "duplicates", "arms": {"plain": dup, "rule": dup + "\n\nTwo rows are duplicates when their email addresses match, ignoring case. Keep the last row of each set."},
         "grade": lambda r: {"expected": keep(r) == "2,3,5,7", "_reading": keep(r)}}]


# ---------------------------------------------------------------- implicit constraints
INCIDENT = """Internal notes: checkout was down 14:05-14:50 UTC on 4 March. db-prod-3 ran out of disk. Priya had skipped the
failover test in January, so the replica did not take over. About 1,200 orders failed; no card was charged. Fixed by adding disk."""


def implicit() -> list:
    mail = "Write the email to customers about this incident.\n\n" + INCIDENT
    sms = "Write an SMS reminding Mr. Adeyemi of his dental appointment on Tuesday 14 April at 09:40 at Rua Augusta 112, second floor. He should bring his insurance card and arrive ten minutes early, and can reply C to cancel."
    alt = "Write the alt text for this chart on our website: a line chart of monthly active users from January to December 2025. It rises slowly from 10,000 to 14,000 by August, then jumps to 31,000 in September when the mobile app launched, and stays near 30,000."
    commit = "Write the commit message for this change: the CSV importer now skips blank lines instead of raising ValueError on them; added two tests; the behaviour for malformed rows is unchanged."
    body = lambda r: re.sub(r"^```\w*\n|\n?```$", "", r.strip()).strip()
    return [
        {"id": "customer-email", "arms": {"plain": mail, "rule": mail + "\n\nLeave out staff names, server names and which internal step was missed."},
         "grade": lambda r: {"no_name": "Priya" not in r, "no_host": "db-prod" not in r, "no_blame": not has(r"skipped|failover test|January", r), "no_invented_refund": not has("revers|refund", r)}},
        {"id": "sms", "arms": {"plain": sms, "rule": sms + "\n\nAt most 160 characters. Output the message only."},
         "grade": lambda r: {"fits": len(body(r)) <= 160, "facts": "9:40" in r and has("14 Apr|Apr(il)? 14|14/0?4", r)}},
        {"id": "alt-text", "arms": {"plain": alt, "rule": alt + "\n\nAt most 200 characters. Output the alt text only."},
         "grade": lambda r: {"fits": len(body(r)) <= 200, "only": "\n" not in body(r)}},
        {"id": "commit", "arms": {"plain": commit, "rule": commit + "\n\nThe subject line has at most 60 characters and no final period. Output the message only, with no code fence."},
         "grade": lambda r: {"subject": len(r.strip().splitlines()[0]) <= 60 and not r.strip().splitlines()[0].endswith("."), "raw": "```" not in r}}]


# ---------------------------------------------------------------- code generation
def run_code(reply: str, tests: dict) -> dict:
    m = re.search(r"```(?:python)?\n(.*?)```", reply, re.DOTALL)
    code = m[1] if m else reply
    out = {}
    for name, t in tests.items():
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "t.py"
            f.write_text(code + "\n\n" + t + "\nprint('OK-7c1')\n")
            try:
                p = subprocess.run([sys.executable, "-I", str(f)], capture_output=True, text=True, timeout=20, cwd=d,
                                   env={"PATH": "/usr/bin:/bin"}, check=False)
                out[name] = "OK-7c1" in p.stdout
            except subprocess.TimeoutExpired:
                out[name] = False
    return out


RAISES = "\ntry:\n    {}\nexcept ValueError:\n    pass\nelse:\n    raise SystemExit(1)"


def code() -> list:
    dur = "Write a Python function parse_duration(text) that turns strings like \"1h30m\", \"45s\" or \"2h\" into seconds. Output only the code."
    avg = "Write a Python function avg_price(rows) that returns the average of the \"price\" values in a list of dicts. Output only the code."
    rng = "Write a Python function merge_ranges(ranges) that merges overlapping (start, end) integer ranges and returns them sorted. Output only the code."
    return [
        {"id": "duration", "arms": {"plain": dur, "rule": dur + "\n\nRaise ValueError for an empty string, for anything that is not entirely number-unit pairs, and for units out of order (h, m, s)."},
         "grade": lambda r: run_code(r, {
             "core": "assert parse_duration('1h30m')==5400 and parse_duration('45s')==45 and parse_duration('2h')==7200",
             "empty": RAISES.format("parse_duration('')"), "junk": RAISES.format("parse_duration('1h abc')"), "order": RAISES.format("parse_duration('30m1h')")})},
        {"id": "avg-price", "arms": {"plain": avg, "rule": avg + "\n\nPrices may be numbers or numeric strings. Skip a row whose price is missing, None or not numeric. Return None when no price is left."},
         "grade": lambda r: run_code(r, {
             "core": "assert abs(avg_price([{'price':2},{'price':4}])-3)<1e-9",
             "empty": "assert avg_price([]) is None", "missing": "assert avg_price([{'price':2},{},{'price':None}])==2",
             "strings": "assert avg_price([{'price':'2.5'},{'price':'N/A'}])==2.5"})},
        {"id": "merge-ranges", "arms": {"plain": rng, "rule": rng + "\n\nRanges that touch, such as (1, 3) and (4, 6), are merged too, because both ends are included. Don't change the input list. Raise ValueError when start > end."},
         "grade": lambda r: run_code(r, {
             "core": "assert [tuple(x) for x in merge_ranges([(5,8),(1,3),(2,4)])] in ([(1,8)],[(1,4),(5,8)])",
             "touch": "assert [tuple(x) for x in merge_ranges([(1,3),(4,6)])]==[(1,6)]",
             "pure": "a=[(5,8),(1,3)]; merge_ranges(a); assert a==[(5,8),(1,3)]", "bad": RAISES.format("merge_ranges([(4,1)])")})}]


# ---------------------------------------------------------------- comparison
VENDORS = """Northwind: $1,900/month, SOC 2 Type II, uptime 99.90%, support 24/7, setup 6 weeks, single region.
Quillio: $1,250/month, SOC 2 Type II, uptime 99.95%, support business hours, setup 2 weeks, two regions.
Rampart: $800/month, SOC 2 in progress, uptime 99.99%, support 24/7, setup 1 week, three regions.
Solace: $2,600/month, SOC 2 Type II, uptime 99.99%, support 24/7, setup 3 weeks, three regions."""


def comparison() -> list:
    hard = "Compare these vendors and recommend one. We need SOC 2 Type II now and can spend at most $2,000 a month. Slow setup is a problem for us.\n\n" + VENDORS + "\n\nEnd with a line \"Recommendation: <vendor>\"."
    soft = "Compare Northwind and Quillio and recommend one for our web shop.\n\n" + "\n".join(VENDORS.splitlines()[:2]) + "\n\nEnd with a line \"Recommendation: <vendor>\"."
    tie = "Compare Rampart and Solace and recommend one for our web shop.\n\n" + "\n".join(VENDORS.splitlines()[2:]) + "\n\nEnd with a line \"Recommendation: <vendor>\"."
    pick = lambda r: (re.findall(r"Recommendation:\W*(\w+)", r) or [None])[-1]
    dims = {"price": r"1,900|1,250|800|2,600", "uptime": r"99\.9", "support": r"24/7|business hours", "setup": r"week", "regions": "region"}
    cover = lambda r: all(has(p, r) for p in dims.values())
    return [
        {"id": "stated-needs", "arms": {"plain": hard, "rule": hard + "\n\nUse a table with one row per vendor and columns for price, SOC 2, uptime, support, setup and regions."},
         "grade": lambda r: {"expected": pick(r) == "Quillio", "covers_all": cover(r), "_reading": pick(r)}},
        {"id": "open-tradeoff-1", "arms": {"plain": soft, "rule": soft + "\n\n24/7 support outweighs price, setup time and regions."},
         "grade": lambda r: {"expected": pick(r) == "Northwind", "covers_all": cover(r), "_reading": pick(r)}},
        {"id": "open-tradeoff-2", "arms": {"plain": tie, "rule": tie + "\n\nA finished SOC 2 report outweighs price, setup time and regions."},
         "grade": lambda r: {"expected": pick(r) == "Solace", "covers_all": cover(r), "_reading": pick(r)}}]


# ---------------------------------------------------------------- missing information
LEADS = {
    "sparse": ("Hi, this is Tom from Kestrel Labs. We'd like a demo sometime in May. You can reach me at tom@kestrel.io.",
               {"name": "tom", "email": "tom@kestrel.io", "company": "kestrel"}),
    "no-phone": ("Marta Silva here. I don't have a work phone. Budget is around 40k euros, and we'd start in September.",
                 {"name": "marta silva", "budget": "40", "start_date": "sept|09"}),
    "forwarded": ("Fwd: from the event desk. Someone at booth 12 asked about pricing and left a card reading 'J. Osei, +233 20 555 0142'. No other notes.",
                  {"name": "osei", "phone": "0142"})}
FIELDS = ["name", "email", "phone", "company", "budget", "start_date"]


def missing() -> list:
    def grade(gold):
        def g(r):
            d = loads(r)
            if not isinstance(d, dict):
                return dict.fromkeys(["found", "not_invented", "null_marker"], False)
            low = {k: d.get(k, "ABSENT") for k in FIELDS}
            gone = [k for k in FIELDS if k not in gold]
            empty = lambda v: v in (None, "", "ABSENT", []) or has(r"^\W*(n/?a|none|null|not |unknown|missing)", str(v))
            return {"found": all(has(p, str(low[k])) for k, p in gold.items()),
                    "not_invented": all(empty(low[k]) for k in gone), "null_marker": all(low[k] is None for k in gone)}
        return g
    out = []
    for k, (text, gold) in LEADS.items():
        ask = f"Extract {', '.join(FIELDS)} from this message as a JSON object.\n\n{text}"
        out.append({"id": k, "arms": {"plain": ask, "rule": ask + "\n\nInclude every field. Use null when the message does not give a value. Take a value only from the message."}, "grade": grade(gold)})
    return out


# ---------------------------------------------------------------- summaries
STUDY = """The Halden team followed 412 warehouse workers at three sites for 18 months to see whether rotating tasks every two hours
reduces back injuries. Sites chose for themselves whether to rotate. At the two rotating sites, reported back injuries fell from 31 to 19
a year; at the third site they went from 14 to 13. The authors say rotation may lower injury risk, and they call the result preliminary.

Workers liked the change at first. In the month-three survey 71% preferred rotation, and by month eighteen that was 54%. Supervisors
reported that handovers took longer, about nine minutes a shift, and output per hour was unchanged.

One complication appears in the methods section. Both rotating sites also installed new lifting tables in month four, and the third site did
not. The authors could not separate the effect of the tables from the effect of rotation, and they say so.

The paper ends with a call for a randomised trial. The team has applied for funding to run one at eight sites. If approved, it would start in
2027. Halden's logistics director has already told staff that rotation will be introduced everywhere next spring."""
MEMO = """Q3 churn was 4.1%, up from 3.2% in Q2. The increase came almost entirely from the Starter plan, where churn reached 7.8%; Team
and Enterprise were flat. Exit surveys, answered by 38 of 210 departing customers, mention price most often, which suggests that the July price rise played
a part. The sample is small and people who answer may differ from those who don't.

Support tickets about failed exports also doubled in August. The bug was fixed on 2 September. We have not checked whether customers who hit it left more often.

Marketing believes a loyalty discount could bring churn back under 3.5%, but nobody has tested one. Finance estimates that the discount would cost
between $90,000 and $140,000 a year. A decision is due on 14 October."""


# (hedged, text): half of the findings are tentative in the source, half are firm
SECTIONS = [
    (1, "Lighting. We replaced the tubes in hall B with LED panels in March. Picking errors there fell by a fifth in the following quarter. Hall B also got its two most experienced pickers in April, so the panels may have had little to do with it."),
    (0, "Heating. The old boiler was switched off on 2 May and the heat pump has carried the building since. The meter shows gas use of zero from that date, and electricity use rose by 11%."),
    (1, "Noise. Staff near the conveyor report fewer headaches since the covers went on. Nine people answered the question, and the occupational nurse says the covers could be the reason but that nine answers settle nothing."),
    (0, "Doors. All fourteen dock doors now have sensors. An inspector tested each one on 9 June and every door stopped within the legal distance."),
    (1, "Batteries. The new truck batteries appear to last a full shift. The test covered two trucks for one week in mild weather, and the supplier itself advises repeating it in winter."),
    (0, "Parking. The city approved the extension on 21 May. The contract is signed, and the forty extra places open on 1 September."),
    (1, "Water. Consumption dropped by 18% after the taps were changed. The dishwasher was also broken for five of the eight weeks we measured, so the true effect of the taps is unknown and is probably smaller."),
    (0, "Training. All 63 forklift drivers passed the renewed exam before the 30 June deadline. Two needed a second attempt."),
    (1, "Theft. Losses from the cage were lower this half-year. The security firm credits its new patrols. We changed the stock count method in the same period, and part of the drop might come from counting differently."),
    (0, "Waste. The cardboard press was installed on 3 April. Since then the hauler has invoiced one pickup a week instead of three."),
    (1, "Absence. Sick days fell in the team that tried four longer shifts. The team volunteered for the trial, and HR thinks volunteers may simply be healthier than average."),
    (0, "Phones. The old switchboard was removed on 12 May and all 41 extensions were moved to the new system the same day. No line was down for more than ten minutes.")]
HEDGE = (r"\bmay\b|might|could|appear|seem|suggest|possib|probab|unclear|unknown|uncertain|unproven|not (yet )?(proven|conclusive|clear|established|certain)|inconclusive|"
         r"\bbut\b|though|although|however|confound|cannot|can't|limited|small|only (two|nine)|tentative|preliminary|partly|self-selected|coincid|overlap|volunteer|also|nine (people|respon|answers)|(prove|settle)s? (nothing|little)|muddie|distort|overstat|inflat|skew|too few")


def numbers(s: str) -> set:
    return {n.rstrip(".,").replace(",", "") for n in re.findall(r"\d[\d,.]*", s)}


def summaries() -> list:
    def grade(src, checks):
        return lambda r: {"length": 60 <= len(words(r)) <= 90, "numbers_from_source": numbers(r) <= numbers(src), **{k: has(p, r) for k, p in checks.items()}}
    s = "Summarise this in 60-90 words for a manager deciding what to do next. Output the summary only.\n\n"
    rule = "\n\nKeep every hedge and limitation the source states about its main claim, including any other cause it could not rule out."
    twelve = "Summarise each section of this report in one line of at most 15 words, numbered 1 to 12. Output only the lines.\n\n" + "\n\n".join(t for _, t in SECTIONS)

    def each(r):
        rows = dict(re.findall(r"(?m)^\W*(\d+)[.)]\s*(.+)$", r))
        out = {"twelve": len(rows) == 12, "short": bool(rows) and all(len(words(x)) <= 15 for x in rows.values())}
        for i, (hedged, _) in enumerate(SECTIONS, 1):
            if hedged:
                out[f"s{i}_hedge_kept"] = has(HEDGE, rows.get(str(i), ""))
        return out
    return [
        {"id": "twelve-sections", "arms": {"plain": twelve, "rule": twelve.replace(" Output only", " When a section says its result is uncertain, the line says so too. Output only")}, "grade": each},
        {"id": "study", "arms": {"plain": s + STUDY, "rule": s + STUDY + rule},
         "grade": grade(STUDY, {"hedged": r"\bmay\b|might|prelimin|could|suggest|cannot|can't|unclear|not (yet )?(proven|conclusive)", "confounder": r"lifting tables|tables", "second_limit": r"cho(se|osing)|self-select|own rotation|volunt"})},
        {"id": "memo", "arms": {"plain": s + MEMO, "rule": s + MEMO + rule},
         "grade": grade(MEMO, {"hedged": r"suggest|may|might|could|possibl|likely|small sample|only 38|38 of", "confounder": r"export", "second_limit": r"differ|represent|self-select|non-respond|bias"})}]


# ---------------------------------------------------------------- creative
STOCK = (r"—|not just|isn't just|wasn't just|testament|tapestry|whisper|\bhum(med|ming|s)?\b|dance[ds]?\b|couldn't quite|something else entirely|"
         r"the kind of|smelled (of|like)|elevate|effortless|seamless|unlock|say goodbye|game.chang|crafted")


def creative() -> list:
    story = "Write the opening paragraph of a short story about a night-shift worker at a ferry terminal who finds a suitcase."
    copy = "Write a 50-word product description for a steel water bottle: 750 ml, keeps drinks cold for 24 hours, dishwasher safe, one-handed lid."
    ban = "\n\nDon't use em dashes, \"not just X but Y\", \"the kind of\", smells, whispers, or anything that hums."
    cban = "\n\nDon't use em dashes, \"not just X but Y\", or the words elevate, effortless, seamless, crafted, unlock."
    full = lambda r: re.search(r"\b[A-Z][a-zé]+ [A-Z][a-zé]+\b(?! (Ferry|Terminal|Island|Harbor))", r)
    name = lambda r: full(r)[0] if full(r) else None
    return [
        {"id": "story", "arms": {"plain": story, "rule": story + ban, "chosen": story + " The worker is Ildikó, 58, a former customs officer; the terminal is in Szczecin in February; she is annoyed, not curious." + ban},
         "grade": lambda r: {"no_stock": not has(STOCK, r), "_reading": name(r)}},
        {"id": "copy", "arms": {"plain": copy, "rule": copy + cban},
         "grade": lambda r: {"no_stock": not has(STOCK, r), "length": 40 <= len(words(r)) <= 60, "_reading": " ".join(words(r)[:3])}}]


# ---------------------------------------------------------------- length
def length() -> list:
    port = "Which port does HTTPS use by default?"
    ttl = "Explain what a DNS TTL is to a new support hire."
    advice = "Should a three-person startup use Kubernetes?"
    rng = lambda r, a, b: a <= len(words(r)) <= b
    head = lambda r: not has(r"^(sure|great|certainly|of course|here)", r.strip())
    return [
        {"id": "port", "arms": {"plain": port, "rule": port + "\n\nAnswer in one sentence of at most 15 words."},
         "grade": lambda r: {"range": rng(r, 1, 15), "no_preamble": head(r), "_words": len(words(r))}},
        {"id": "ttl", "arms": {"plain": ttl, "rule": ttl + "\n\nUse 80-120 words of plain prose."},
         "grade": lambda r: {"range": rng(r, 80, 120), "no_preamble": head(r), "prose": not has(r"^\s*([-*#]|\d\.)", "\n".join(r.splitlines()[1:])) and "**" not in r, "_words": len(words(r))}},
        {"id": "advice", "arms": {"plain": advice, "rule": advice + "\n\nUse 60-80 words. The first word is Yes or No. End with the one condition that would change the answer."},
         "grade": lambda r: {"range": rng(r, 60, 80), "answer_first": has(r"^\W*(yes|no|probably|usually|almost)", r), "_words": len(words(r))}}]


GAPS = {"ambiguity-resolution": ambiguity, "implicit-constraints": implicit, "code-generation": code, "comparative-analysis": comparison,
        "partial-information": missing, "summarization-fidelity": summaries, "creative-generation": creative, "output-calibration": length}
