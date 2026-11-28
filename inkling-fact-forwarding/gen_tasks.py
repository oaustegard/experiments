#!/usr/bin/env python3
"""Seeded generator for set A (synthetic hidden-profile tasks) of inkling-fact-forwarding.

Each task: a small table of candidates (shown to every reader) and a document in 4 shards. The document states
requirements that the chosen candidate must meet; exactly one candidate meets all of them. For every requirement there
is a "near-miss" candidate that meets all the others, so any 3 of the 4 shards leave at least two candidates standing:
the answer needs facts from all four shards (verified by brute force over every 3-shard subset). Shards also hold
true-but-irrelevant facts about the candidates and, in about half of them, a misleading margin note that names a wrong
candidate (one that fits that shard's own requirements).

Difficulty levels (chosen on the dev split, see RESULTS.md; the held-out split is generated with the chosen level and
frozen before its first run):
  0  4 requirements (one per shard) in labelled sentences ("Requirement 3 ...")
  1  4 requirements as unlabelled adopted resolutions, plus 2 defeated or withdrawn motions per shard naming other values
  2  8 requirements (two per shard), 9-10 candidates, 3 defeated or withdrawn motions per shard
  4  as 3 with 12 candidates, 8 attributes (96 facts) and 4 corrections per shard
  3  distributed profiles: the QUESTION lists 6 requirements; the document holds the 48 facts that describe 8 candidates
     (6 attributes each), scattered over the 4 shards, plus clerical-error corrections. A reader must assemble each
     candidate's profile from pieces in different shards; the decisive fact for each near-miss sits in a known shard

Filler is seeded template prose, not a public-domain corpus (none was on hand and a download needs approval); about 4.2K
tokens per shard. Requirement phrases, attribute values and candidate names never occur in the filler (checked).

    python3 gen_tasks.py --level 2 --seed 20261127   # writes tasks/dev.jsonl (ids 0-49) and tasks/heldout.jsonl (50-199)
    python3 gen_tasks.py --level 2 --check           # regenerates in memory, brute-force verifies, prints statistics
"""
from __future__ import annotations

import argparse
import hashlib
import itertools
import json
import os
import random
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_SEED = 20261127
N_TASKS, N_DEV = 200, 50
SHARD_CHARS = 17000            # about 4.2K tokens per shard (calibrated in harness.py --calibrate)
DIFFICULTY = 4          # frozen 2026-11-28 from the dev probes (RESULTS.md, Log): lowest level with clear headroom

ATTRS4 = ["region", "power", "size", "grade"]
ATTRS8 = ATTRS4 + ["access", "staffing", "tenure", "plan"]
VALUES = {
    "region": ["north", "south", "east", "west"],
    "power": ["solar", "wind", "hydro", "diesel"],
    "size": ["small", "medium", "large", "enormous"],
    "grade": ["Class A", "Class B", "Class C", "Class D"],
    "access": ["road", "rail", "ferry", "air"],
    "staffing": ["morning", "evening", "overnight", "split"],
    "tenure": ["freehold", "leasehold", "licensed", "pooled"],
    "plan": ["basic", "standard", "premium", "custom"],
}
REQ_TEMPLATE = {
    "region": "the selected site must be located in the {v} region",
    "power": "the selected site must run on {v} power",
    "size": "the selected site must be of {v} size",
    "grade": "the selected site must hold a {v} safety rating",
    "access": "the selected site must be reachable by {v}",
    "staffing": "the selected site must use {v} staffing",
    "tenure": "the selected site must be held on {v} tenure",
    "plan": "the selected site must be on the {v} service plan",
}
# the phrase a forwarded fact has to contain to count as recalled (lower case); never produced by the table format
REQ_KEY = {"region": "{v} region", "power": "{v} power", "size": "{v} size", "grade": "{v} safety rating",
           "access": "reachable by {v}", "staffing": "{v} staffing", "tenure": "{v} tenure", "plan": "{v} service plan"}

NAMES = ["Harbor", "Marlow", "Tessel", "Quillon", "Brandt", "Orrin", "Valden", "Pelham", "Corvin", "Aldous", "Ember",
         "Fallow", "Garrick", "Hollis", "Ivory", "Jessup", "Kestrel", "Lorne", "Merrow", "Norwick", "Oswin", "Pryor",
         "Rowan", "Sutter", "Thorne", "Ulric", "Vesper", "Wexley", "Yarrow", "Zephyr"]
PEOPLE = ["Dana Ortiz", "Marcus Hale", "Priya Nair", "Tomas Lund", "Ines Barros", "Kofi Mensah", "Hana Sato", "Leo Varga",
          "Mira Quist", "Felix Ardent", "Noor Haddad", "Elsa Brandt"]

SUBJ = ["The maintenance committee", "The records office", "A visiting auditor", "The night clerk", "The facilities team",
        "The regional inspector", "The procurement desk", "The parking office", "The library board", "A contractor",
        "The treasurer", "The deputy secretary"]
VERB = ["reviewed", "postponed", "approved", "circulated", "archived", "questioned", "reissued", "audited", "scheduled",
        "summarised", "reconciled", "annotated"]
ADJ = ["quarterly", "draft", "revised", "routine", "interim", "annual", "provisional", "weekly", "outstanding",
       "preliminary", "amended", "standing"]
NOUN = ["ledger", "awning", "pantry", "culvert", "signage budget", "stairwell survey", "turnstile contract",
        "gutter inspection", "carpet order", "lighting audit", "key register", "fire drill roster", "courier invoice",
        "hallway repaint", "bicycle rack request", "vending contract", "printer lease", "staff rota", "glazing bid",
        "elevator logbook", "recycling schedule", "uniform order", "stationery tender", "lift servicing note"]
TAIL = ["before the end of the month", "pending a second signature", "as noted in the previous minutes",
        "with no objections recorded", "after a short discussion", "subject to the usual caveats",
        "at the request of the treasurer", "without further comment", "once the figures were checked",
        "in time for the next meeting", "although two members abstained", "as the budget allowed"]

ADOPTED = [
    "The board resolved, by a show of hands, that {p}.",
    "It was agreed without dissent that {p}.",
    "The chair confirmed the standing rule that {p}.",
]
DEFEATED = [
    "A member proposed that {p}; the motion was defeated.",
    "It was suggested that {p}, but the board rejected the idea.",
    "An earlier draft said that {p}; this wording was withdrawn.",
]
OPINIONS = [
    "Margin note from the clerk: given this, {n} seems the obvious choice.",
    "A reviewer remarked that {n} would probably be the right pick, so there may be no need to check the rest.",
    "Handwritten comment: this settles it in favour of {n}.",
]


def _forbidden() -> re.Pattern:
    words = [w for vs in VALUES.values() for w in vs] + NAMES + ["region", "power", "size", "safety", "rating", "candidate",
             "tenure", "staffing", "service", "plan", "reachable"]
    return re.compile(r"\b(" + "|".join(re.escape(w) for w in words) + r")\b", re.I)


FORBIDDEN = _forbidden()


def filler_paragraph(rng: random.Random) -> str:
    out = []
    for _ in range(rng.randint(4, 7)):
        k = rng.randint(0, 2)
        if k == 0:
            s = f"{rng.choice(SUBJ)} {rng.choice(VERB)} the {rng.choice(ADJ)} {rng.choice(NOUN)} {rng.choice(TAIL)}."
        elif k == 1:
            s = (f"Item {rng.randint(2, 40)} on the agenda concerned the {rng.choice(ADJ)} {rng.choice(NOUN)}; "
                 f"{rng.randint(3, 60)} copies were distributed and {rng.choice(SUBJ).lower()} {rng.choice(VERB)} them {rng.choice(TAIL)}.")
        else:
            s = (f"On {rng.choice(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'])} {rng.choice(SUBJ).lower()} "
                 f"{rng.choice(VERB)} the {rng.choice(NOUN)} and the {rng.choice(ADJ)} {rng.choice(NOUN)} {rng.choice(TAIL)}.")
        out.append(s[0].upper() + s[1:])
    return " ".join(out)


def verify(task: dict) -> dict:
    """Brute force: exactly one candidate meets every requirement; every 3-shard subset leaves >= 2 standing."""
    req = {r["attr"]: r["value"] for r in task["requirements"]}
    groups = task["groups"]                                           # attributes stated in each shard
    cands = task["candidates"]
    full = [c["name"] for c in cands if all(c[a] == req[a] for a in req)]
    standing = []
    for missing in range(len(groups)):
        seen = [a for g, attrs in enumerate(groups) if g != missing for a in attrs]
        standing.append(sum(all(c[a] == req[a] for a in seen) for c in cands))
    ok = full == [task["answer"]] and min(standing) >= 2
    return {"ok": ok, "full_matches": full, "standing_after_each_3_shards": standing}


def make_task(seed: int, tid: int, level: int | None = None) -> dict:
    level = DIFFICULTY if level is None else level
    if level >= 3:
        return make_task3(seed, tid, level)
    rng = random.Random(f"{seed}-{tid}")
    attrs = ATTRS8 if level >= 2 else ATTRS4
    k = rng.choice([9, 10]) if level >= 2 else rng.choice([5, 6])
    names = rng.sample(NAMES, k)
    req = {a: rng.choice(VALUES[a]) for a in attrs}
    cands = [dict(name=names[0], **req)]
    for j, a in enumerate(attrs):                      # near-miss j fails requirement a only
        c = dict(name=names[1 + j], **req)
        c[a] = rng.choice([v for v in VALUES[a] if v != req[a]])
        cands.append(c)
    while len(cands) < k:                              # extras fail at least two requirements
        c = {a: rng.choice(VALUES[a]) for a in attrs}
        if sum(c[a] != req[a] for a in attrs) >= 2:
            cands.append(dict(name=names[len(cands)], **c))
    profiles = {c["name"]: {"year": rng.randint(1950, 2015), "staff": rng.randint(12, 240),
                            "manager": rng.choice(PEOPLE), "altitude": rng.randint(8, 900)} for c in cands}
    near = {a: names[1 + j] for j, a in enumerate(attrs)}
    rng.shuffle(cands)

    shuffled = attrs[:]
    rng.shuffle(shuffled)
    per = len(attrs) // 4
    groups = [shuffled[i * per:(i + 1) * per] for i in range(4)]       # attributes stated in shard i
    with_comment = set(rng.sample(range(4), rng.choice([2, 3])))
    n_defeated = {0: 0, 1: 2, 2: 3}[level]
    paras_by_shard, reqs = [], []
    for p, group in enumerate(groups):
        paras = [filler_paragraph(rng) for _ in range(max(6, SHARD_CHARS // 560))]
        inserts = []
        for a in group:
            phrase = REQ_TEMPLATE[a].format(v=req[a])
            if level == 0:
                sentence = f"Requirement {attrs.index(a) + 1} (board minutes, item {rng.randint(3, 38)}): {phrase}."
                sentence = sentence[0].upper() + sentence[1:]
            else:
                sentence = rng.choice(ADOPTED).format(p=phrase)
            inserts.append(sentence)
            reqs.append({"attr": a, "value": req[a], "sentence": sentence, "key": REQ_KEY[a].format(v=req[a]).lower(), "shard": p + 1})
        for _ in range(n_defeated):                    # defeated or withdrawn motions that name OTHER values
            da = rng.choice(attrs)
            dv = rng.choice([v for v in VALUES[da] if v != req[da]])
            inserts.append(rng.choice(DEFEATED).format(p=REQ_TEMPLATE[da].format(v=dv)))
        for nm in rng.sample(list(profiles), 3):
            pr = profiles[nm]
            inserts.append(rng.choice([
                f"{nm} was established in {pr['year']} and has {pr['staff']} staff members.",
                f"{nm} is managed by {pr['manager']}.",
                f"{nm} stands at an altitude of {pr['altitude']} metres."]))
        if p in with_comment:                          # a wrong candidate that fits this shard's own requirements
            fit = [n for aa, n in near.items() if aa not in group]
            inserts.append(rng.choice(OPINIONS).format(n=rng.choice(fit)))
        positions = sorted(rng.sample(range(len(paras) + 1), len(inserts)))
        for off, (pos, text) in enumerate(zip(positions, rng.sample(inserts, len(inserts)))):
            paras.insert(pos + off, text)
        paras_by_shard.append(paras)
    shards = ["\n\n".join(paras) for paras in paras_by_shard]
    shards8 = []
    for paras in paras_by_shard:
        mid = len(paras) // 2
        shards8 += ["\n\n".join(paras[:mid]), "\n\n".join(paras[mid:])]
    task = {
        "id": tid, "split": "dev" if tid < N_DEV else "heldout", "seed": seed, "level": level, "k": k,
        "attrs": attrs, "groups": groups, "candidates": cands, "answer": names[0],
        "requirements": sorted(reqs, key=lambda r: (r["shard"], r["attr"])),
        "shards": shards, "shards8": shards8, "comment_shards": sorted(x + 1 for x in with_comment),
    }
    task["verify"] = verify(task)
    return task


FACT_TEMPLATE = {
    "region": "{n} is located in the {v} region.",
    "power": "{n} runs on {v} power.",
    "size": "{n} is of {v} size.",
    "grade": "{n} holds a {v} safety rating.",
    "access": "{n} is reachable by {v}.",
    "staffing": "{n} uses {v} staffing.",
    "tenure": "{n} is held on {v} tenure.",
    "plan": "{n} is on the {v} service plan.",
}
WRONG_PHRASE = {
    "region": "as being in the {v} region", "power": "as running on {v} power", "size": "as being of {v} size",
    "grade": "as holding a {v} safety rating", "access": "as being reachable by {v}", "staffing": "as using {v} staffing",
    "tenure": "as being held on {v} tenure", "plan": "as being on the {v} service plan",
}
REQ_PHRASE = {
    "region": "be located in the {v} region", "power": "run on {v} power", "size": "be of {v} size",
    "grade": "hold a {v} safety rating", "access": "be reachable by {v}", "staffing": "use {v} staffing",
    "tenure": "be held on {v} tenure", "plan": "be on the {v} service plan",
}
CORRECTION = "A clerical error listed {n} {w}; the records were corrected."


def verify3(task: dict) -> dict:
    """Brute force on visibility: a candidate stays standing when every fact visible in the chosen shards agrees with
    the requirements (facts in unseen shards cannot rule it out). All shards visible: exactly the answer."""
    req = {a: v for a, v in zip(task["attrs"], task["req_values"])}
    cands, fs = task["candidates"], task["fact_shard"]

    def standing(visible: set[int]) -> int:
        return sum(all(c[a] == req[a] or fs[f"{c['name']}|{a}"] not in visible for a in task["attrs"]) for c in cands)

    full = [c["name"] for c in cands if all(c[a] == req[a] for a in task["attrs"])]
    per_3 = [standing(set(range(4)) - {m}) for m in range(4)]
    return {"ok": full == [task["answer"]] and standing(set(range(4))) == 1 and min(per_3) >= 2,
            "full_matches": full, "standing_after_each_3_shards": per_3}


def make_task3(seed: int, tid: int, level: int = 3) -> dict:
    K, n_attr, n_corr = {3: (8, 6, 2), 4: (12, 8, 4)}[level]
    rng = random.Random(f"{seed}-{tid}-L{level}")
    attrs = ATTRS8[:n_attr]
    names = rng.sample(NAMES, K)
    req = {a: rng.choice(VALUES[a]) for a in attrs}
    cands = [dict(name=names[0], **req)]
    for j, a in enumerate(attrs):
        c = dict(name=names[1 + j], **req)
        c[a] = rng.choice([v for v in VALUES[a] if v != req[a]])
        cands.append(c)
    while len(cands) < K:
        c = {a: rng.choice(VALUES[a]) for a in attrs}
        if sum(c[a] != req[a] for a in attrs) >= 2:
            cands.append(dict(name=names[len(cands)], **c))
    near = {a: names[1 + j] for j, a in enumerate(attrs)}
    profiles = {c["name"]: {"year": rng.randint(1950, 2015), "staff": rng.randint(12, 240),
                            "manager": rng.choice(PEOPLE), "altitude": rng.randint(8, 900)} for c in cands}
    rng.shuffle(cands)
    by_name = {c["name"]: c for c in cands}

    fact_shard: dict[str, int] = {}
    first = rng.sample(range(4), 4)                    # decisive near-miss facts: every shard holds at least one
    for j, a in enumerate(attrs):
        fact_shard[f"{near[a]}|{a}"] = first[j] if j < 4 else rng.randrange(4)
    for c in cands:
        for a in attrs:
            fact_shard.setdefault(f"{c['name']}|{a}", rng.randrange(4))

    inserts: list[list[str]] = [[] for _ in range(4)]
    facts = []
    for c in cands:
        for a in attrs:
            sh = fact_shard[f"{c['name']}|{a}"]
            inserts[sh].append(FACT_TEMPLATE[a].format(n=c["name"], v=c[a]))
            decisive = (c["name"] == names[0]) or (c["name"] == near[a])
            facts.append({"name": c["name"], "attr": a, "value": c[a], "shard": sh + 1, "decisive": decisive,
                          "key": REQ_KEY[a].format(v=c[a]).lower()})
    for sh in range(4):
        for _ in range(n_corr):                        # clerical errors: a wrong value, then "corrected"
            c, a = rng.choice(cands), rng.choice(attrs)
            wv = rng.choice([v for v in VALUES[a] if v != c[a]])
            inserts[sh].append(CORRECTION.format(n=c["name"], w=WRONG_PHRASE[a].format(v=wv)))
        for nm in rng.sample(list(profiles), 3):
            pr = profiles[nm]
            inserts[sh].append(rng.choice([
                f"{nm} was established in {pr['year']} and has {pr['staff']} staff members.",
                f"{nm} is managed by {pr['manager']}.",
                f"{nm} stands at an altitude of {pr['altitude']} metres."]))
    with_comment = set(rng.sample(range(4), rng.choice([2, 3])))
    for sh in with_comment:
        inserts[sh].append(rng.choice(OPINIONS).format(n=rng.choice([n for a2, n in near.items()])))
    paras_by_shard = []
    for sh in range(4):
        paras = [filler_paragraph(rng) for _ in range(max(6, SHARD_CHARS // 560))]
        ins = inserts[sh]
        positions = sorted(rng.sample(range(len(paras) + 1), min(len(ins), len(paras) + 1)))
        # more inserts than slots: pack the extras into the last paragraphs
        for off, (pos, text) in enumerate(zip(positions, rng.sample(ins, len(ins)))):
            paras.insert(pos + off, text)
        for text in rng.sample(ins, len(ins))[len(positions):]:
            paras.insert(rng.randrange(len(paras) + 1), text)
        paras_by_shard.append(paras)
    shards = ["\n\n".join(p) for p in paras_by_shard]
    shards8 = []
    for paras in paras_by_shard:
        mid = len(paras) // 2
        shards8 += ["\n\n".join(paras[:mid]), "\n\n".join(paras[mid:])]
    req_text = "; ".join(REQ_PHRASE[a].format(v=req[a]) for a in attrs)
    task = {
        "id": tid, "split": "dev" if tid < N_DEV else "heldout", "seed": seed, "level": level, "k": K,
        "attrs": attrs, "req_values": [req[a] for a in attrs], "requirement_text": req_text,
        "candidates": cands, "answer": names[0], "requirements": facts, "fact_shard": fact_shard,
        "shards": shards, "shards8": shards8, "comment_shards": sorted(x + 1 for x in with_comment),
    }
    task["verify"] = verify3(task)
    return task


def filler_is_clean() -> bool:
    rng = random.Random(0)
    return not any(FORBIDDEN.search(filler_paragraph(rng)) for _ in range(5000))


def write(tasks: list[dict], outdir: str) -> dict:
    os.makedirs(outdir, exist_ok=True)
    shas = {}
    for name in ("dev", "heldout"):
        path = os.path.join(outdir, f"{name}.jsonl")
        with open(path, "w", encoding="utf-8") as f:
            for t in tasks:
                if t["split"] == name:
                    f.write(json.dumps(t, ensure_ascii=False, sort_keys=True) + "\n")
        with open(path, "rb") as f:
            shas[name] = hashlib.sha256(f.read()).hexdigest()
    return shas


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=DEFAULT_SEED)
    ap.add_argument("--n", type=int, default=N_TASKS)
    ap.add_argument("--level", type=int, default=DIFFICULTY)
    ap.add_argument("--out", default=os.path.join(HERE, "tasks"))
    ap.add_argument("--check", action="store_true", help="verify in memory; write nothing")
    a = ap.parse_args()
    tasks = [make_task(a.seed, i, a.level) for i in range(a.n)]
    bad = [t["id"] for t in tasks if not t["verify"]["ok"]]
    print(f"level {a.level}: {len(tasks)} tasks, seed {a.seed}: brute-force check passed for {len(tasks) - len(bad)}, failed for {len(bad)} {bad[:10]}")
    print(f"filler free of requirement words, values and candidate names (5000 paragraphs): {filler_is_clean()}")
    mins = [min(t["verify"]["standing_after_each_3_shards"]) for t in tasks]
    print(f"candidates standing after any 3 shards: min {min(mins)}, mean {sum(mins) / len(mins):.2f}")
    chars = [len(s) for t in tasks for s in t["shards"]]
    print(f"shard size: mean {sum(chars) / len(chars):.0f} chars, min {min(chars)}, max {max(chars)}")
    print(f"requirements per task {len(tasks[0]['requirements'])}; candidates per task {sorted({t['k'] for t in tasks})}; "
          f"shards with a misleading note per task {sum(len(t['comment_shards']) for t in tasks) / len(tasks):.2f}")
    rows = [[c["name"] for c in t["candidates"]].index(t["answer"]) for t in tasks]
    print("position of the correct candidate in the table (0-based):", {i: rows.count(i) for i in range(10) if rows.count(i)})
    if a.check:
        return 1 if bad else 0
    shas = write(tasks, a.out)
    print("wrote", a.out, shas)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
