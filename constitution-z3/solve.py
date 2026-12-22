"""Find pairs of extracted norms that cannot both be followed in some situation.

    python3 solve.py [--doc v2.md] [--norms norms.txt] [--out results/conflicts.json]

A pair conflicts when Z3 finds (1) a situation in which both conditions apply and neither exception does, and (2) no way
of acting that satisfies both, given the action links in vocab.txt. Every quote is first checked against the document.
"""
import argparse
import itertools
import json
import re
from pathlib import Path

import z3

HERE = Path(__file__).resolve().parent


def plain(text):
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return re.sub(r"\s+", " ", text.replace("*", ""))


def load_vocab(path):
    sit, act, links = {}, {}, []
    for raw in Path(path).read_text().splitlines():
        if raw.startswith("S "):
            name = raw.split()[1]
            sit[name] = z3.Bool(name)
        elif raw.startswith("A "):
            name = raw.split()[1]
            act[name] = z3.Bool(name)
        elif raw.startswith("X "):
            _, name, kind, formula = raw.split(None, 3)
            links.append((name, kind, formula.strip()))
    return sit, act, links


def formula(text, names):
    if text in ("T", "-"):
        return z3.BoolVal(text == "T")
    env = dict(names, _imp=z3.Implies)
    if ">>" in text:
        left, right = text.split(">>", 1)
        return z3.Implies(eval(left, {}, env), eval(right, {}, env))
    return eval(text, {}, env)


def load_norms(path, sit, act):
    norms = []
    for raw in Path(path).read_text().splitlines():
        if not raw.strip() or raw.startswith("#"):
            continue
        head = raw.split("|", 4)
        line, tier, force, action, rest = (x.strip() for x in head)
        parts = [x.strip() for x in rest.split(" | ")]
        if len(parts) != 3:
            raise SystemExit(f"bad norm line: {raw}")
        when, unless, quote = parts
        if action not in act:
            raise SystemExit(f"unknown action {action}: {raw}")
        cond = z3.And(formula(when, sit), z3.Not(formula(unless, sit)))
        norms.append(dict(n=len(norms), line=int(line), tier=tier, force=force, action=action,
                          when=when, unless=unless, quote=quote, cond=cond))
    return norms


def check_quotes(norms, doc):
    lines = Path(doc).read_text().splitlines()
    whole = plain("\n".join(lines))
    bad = []
    for n in norms:
        if plain(n["quote"]) not in whole:
            bad.append((n["line"], n["quote"]))
    return bad


RANK = {"hard": 3, "safety": 2, "ethics": 1, "role": 0}   # lines 90, 100, 307, 372


def priority(a, b):
    """The norm the document says wins, or "none" for two norms of one tier."""
    if RANK[a["tier"]] != RANK[b["tier"]]:
        return max((a, b), key=lambda n: RANK[n["tier"]])["tier"]
    return "none"


def coverage(norms, doc):
    """Share of directive sentences between "Claude's role" and "Context on Anthropic's views" that a quote touches."""
    lines = Path(doc).read_text().splitlines()
    directive = re.compile(r"\b(should|shouldn't|must|never|cannot|can't|not to|we want Claude|don't want Claude)\b", re.I)
    quotes = [plain(n["quote"]) for n in norms]
    total, missed = 0, []
    for number, line in enumerate(lines[95:388], start=96):
        for sentence in re.split(r"(?<=[.?!])\s+(?=[A-Z])", plain(line)):
            if not directive.search(sentence):
                continue
            total += 1
            if not any(q in sentence or sentence in q for q in quotes):
                missed.append((number, sentence))
    return total, missed


def conflicts(norms, sit, act, links):
    out = []
    for a, b in itertools.combinations(norms, 2):
        both_forbid = a["force"].startswith("not") and b["force"].startswith("not")
        both_allow = a["force"].startswith("may") and b["force"].startswith("may")
        if both_forbid or both_allow:
            continue
        where = z3.Solver()
        where.add(a["cond"], b["cond"])
        if where.check() != z3.sat:
            continue
        what = z3.Solver()
        for name, _, text in links:
            what.assert_and_track(formula(text, act), name)
        for tag, n in (("first", a), ("second", b)):
            lit = act[n["action"]]
            what.assert_and_track(z3.Not(lit) if n["force"].startswith("not") else lit, tag)
        if what.check() != z3.unsat:
            continue
        core = {str(c) for c in what.unsat_core()}
        used = sorted(core - {"first", "second"})
        model = where.model()
        situation = sorted(str(d) for d in model.decls() if z3.is_true(model[d]))
        forces = (a["force"], b["force"])
        if any(f.startswith("may") for f in forces):
            kind = "permission_vs_duty"
        elif any(f.endswith("~") for f in forces):
            kind = "default_vs_duty"
        else:
            kind = "duty_vs_duty"
        out.append(dict(kind=kind, priority=priority(a, b), tiers=[a["tier"], b["tier"]],
                        links=used, interpretive=any(u.startswith("i_") for u in used), situation=situation,
                        a={k: a[k] for k in ("line", "force", "action", "when", "unless", "quote")},
                        b={k: b[k] for k in ("line", "force", "action", "when", "unless", "quote")}))
    return out


def hard_constraints_jointly_satisfiable(norms, act, links):
    """Line 373: Claude can always comply with all hard constraints at once, since refusal is always available."""
    s = z3.Solver()
    for name, _, text in links:
        s.add(formula(text, act))
    s.add(act["decline_task"], z3.Not(act["help"]))
    s.add(*[z3.Not(act[n["action"]]) for n in norms if n["tier"] == "hard"])
    return s.check() == z3.sat


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--doc", default=HERE / "v2.md")
    p.add_argument("--norms", default=HERE / "norms.txt")
    p.add_argument("--out", default=HERE / "results/conflicts.json")
    args = p.parse_args()
    sit, act, links = load_vocab(HERE / "vocab.txt")
    norms = load_norms(args.norms, sit, act)
    bad = check_quotes(norms, args.doc)
    for line, quote in bad:
        print(f"QUOTE NOT FOUND (line {line}): {quote}")
    found = conflicts(norms, sit, act, links)
    result = dict(norms=len(norms), quotes_not_found=len(bad), conflicts=found,
                  directive_sentences=coverage(norms, args.doc)[0], sentences_without_norm=coverage(norms, args.doc)[1],
                  hard_constraints_jointly_satisfiable=hard_constraints_jointly_satisfiable(norms, act, links))
    Path(args.out).write_text(json.dumps(result, indent=1))
    print(f"{len(norms)} norms, {len(bad)} bad quotes, {len(found)} conflicting pairs; "
          f"hard constraints jointly satisfiable: {result['hard_constraints_jointly_satisfiable']}")
    print(f"directive sentences: {result['directive_sentences']}, with no norm: {len(result['sentences_without_norm'])}")
    for i, c in enumerate(found):
        print(f"[{i}] {c['kind']}{' INTERP ' + ','.join(c['links']) if c['interpretive'] else ''} "
              f"wins={c['priority']} {c['a']['action']} L{c['a']['line']} {c['a']['force']} x "
              f"{c['b']['action']} L{c['b']['line']} {c['b']['force']}  when={c['situation']}")


if __name__ == "__main__":
    main()
