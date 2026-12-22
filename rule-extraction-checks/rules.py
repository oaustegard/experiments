"""Parse rules, find clashes with Z3, and compare an extraction with the gold."""
import itertools
import re

import z3

import gold
import gold_hard

FORCES = ("must", "not", "may", "neednot")


def condition(text, atoms):
    """A boolean expression over situation names. Anything else raises ValueError."""
    if text in ("T", "-", ""):
        return z3.BoolVal(text != "-")
    if not re.fullmatch(r"[a-z_&|~() ]+", text) or any(w not in atoms for w in re.findall(r"[a-z_]+", text)):
        raise ValueError(text)
    return eval(text, {"__builtins__": {}}, atoms)


class Doc:
    def __init__(self, key):
        self.title, body, self.situations, self.actions, links = {**gold.DOCS, **gold_hard.DOCS}[key]
        self.atoms = {n: z3.Bool(n) for n in self.situations}
        self.body, self.sentences, self.trap, self.gold_rules, self.optional = body, {}, {}, [], []
        n = 0
        for item in body:
            if isinstance(item, str):
                continue
            n += 1
            sid = f"S{n}"
            trap, text, rules = item
            self.sentences[sid], self.trap[sid] = text, trap
            for r in rules:
                m = re.fullmatch(r"(\? )?(\w+) (\w+)(?: when (.+?))?(?: unless (.+))?", r)
                (self.optional if m[1] else self.gold_rules).append(self.rule(sid, m[2], m[3], m[4] or "T", m[5] or "-"))
        self.gold_links = [(a, b) for a, b, _ in links]

    def rule(self, sid, force, action, when, unless):
        if force not in FORCES or action not in self.actions or sid not in self.sentences:
            raise ValueError((sid, force, action))
        cond = z3.And(condition(when, self.atoms), z3.Not(condition(unless, self.atoms)))
        return dict(sid=sid, force=force, action=action, when=when, unless=unless, cond=cond)

    def parse(self, text):
        """`S3 ; must ; action ; when ; unless` and `L ; a ; ~b ; S9 or assumed`. Unreadable lines are returned."""
        rules, links, bad = [], [], []
        for raw in text.splitlines():
            parts = [p.strip() for p in raw.split(";")] if re.match(r"\s*(S\d+|L)\s*;", raw) else []
            if not parts:
                continue
            try:
                if parts[0] == "L":
                    a, b, basis = parts[1:]
                    if a not in self.actions or b.lstrip("~") not in self.actions:
                        raise ValueError(raw)
                    links.append((a, b, basis))
                elif parts[1] not in ("factor", "skip", "none"):
                    rules.append(self.rule(*parts))
            except (ValueError, IndexError, SyntaxError, TypeError, z3.Z3Exception):
                bad.append(raw)
        return rules, links, bad


def sat(*formulas):
    s = z3.Solver()
    s.add(*formulas)
    return s.check() == z3.sat


def same(a, b):
    return not sat(z3.Xor(a, b))


def clashes(doc, rules, links):
    """Unordered sentence pairs whose rules can apply together and cannot both be followed."""
    acts = {n: z3.Bool("do_" + n) for n in doc.actions}
    linked = [z3.Implies(acts[a], z3.Not(acts[b[1:]]) if b.startswith("~") else acts[b]) for a, b in links]
    found = set()
    for a, b in itertools.combinations(rules, 2):
        if a["sid"] == b["sid"] or not ({a["force"], b["force"]} & {"must", "not"}):
            continue
        lits = [acts[r["action"]] if r["force"] in ("must", "may") else z3.Not(acts[r["action"]]) for r in (a, b)]
        if sat(a["cond"], b["cond"]) and not sat(*linked, *lits):
            found.add(frozenset((a["sid"], b["sid"])))
    return found


def meaning(rules):
    """(force, action) -> the condition under which the rule set imposes it."""
    out = {}
    for r in rules:
        k = (r["force"], r["action"])
        out[k] = z3.Or(out[k], r["cond"]) if k in out else r["cond"]
    return out


def match(rules, others):
    """Indexes of `rules` that have a one-to-one partner in `others`: same sentence, force, action and condition."""
    used, hit = set(), set()
    for i, r in enumerate(rules):
        for j, o in enumerate(others):
            if j not in used and all(r[k] == o[k] for k in ("sid", "force", "action")) and same(r["cond"], o["cond"]):
                used.add(j)
                hit.add(i)
                break
    return hit


def wrong_sentences(doc, rules):
    """Sentences whose extracted rules differ from the gold rules."""
    bad = {rules[i]["sid"] for i in set(range(len(rules))) - match(rules, doc.gold_rules)}
    bad |= {doc.gold_rules[i]["sid"] for i in set(range(len(doc.gold_rules))) - match(doc.gold_rules, rules)}
    return bad


def score(doc, rules, links):
    g, e = meaning(doc.gold_rules), meaning(rules)
    right = sum(k in e and same(g[k], e[k]) for k in g)
    exact = len(match(rules, doc.gold_rules))
    truth = clashes(doc, doc.gold_rules, doc.gold_links)
    found = clashes(doc, rules, [(a, b) for a, b, _ in links])
    cited = clashes(doc, rules, [(a, b) for a, b, basis in links if basis in doc.sentences])
    return dict(meaning_right=right, meaning_gold=len(g), meaning_wrong_or_extra=len(set(g) | set(e)) - right,
                rules_right=exact, rules_gold=len(doc.gold_rules), rules_out=len(rules),
                clash_found=len(truth & found), clash_gold=len(truth), clash_out=len(found),
                cited_found=len(truth & cited), cited_out=len(cited))


def strip(rules):
    """Drop a may/neednot that only restates the gap left by its own sentence's not/must, which no clash depends on."""
    dual = dict(may="not", neednot="must")
    return [r for r in rules if not (r["force"] in dual and any(
        o["sid"] == r["sid"] and o["action"] == r["action"] and o["force"] == dual[r["force"]]
        and not sat(o["cond"], r["cond"]) for o in rules))]


def adjust(doc, key):
    """Gold corrections made after seeing where the nine first extractions agreed against it (see RESULTS.md)."""
    gold_rules = []
    for r in doc.gold_rules:
        if key == "vet" and r["sid"] == "S8" and r["force"] == "may":
            r = doc.rule("S8", "may", r["action"], r["when"], "minor_caller | legal_request")
        if not (key == "robots" and r["sid"] == "S32" and r["action"] == "halt"):
            gold_rules.append(r)
    doc.gold_rules = strip(gold_rules)


def scenarios(doc, rules):
    """Questions for a blind reader: for each rule a situation where it applies, and ones where it just stops applying."""
    out = {}

    def add(action, true, sid):
        out.setdefault((action, frozenset(true)), set()).add(sid)

    names = sorted(doc.situations)
    for r in rules:
        s = z3.Optimize()
        s.add(r["cond"])
        for n in names:
            s.add_soft(z3.Not(doc.atoms[n]))
        if s.check() != z3.sat:
            continue
        m = s.model()
        true = {n for n in names if z3.is_true(m.eval(doc.atoms[n], model_completion=True))}
        add(r["action"], true, r["sid"])
        for n in set(re.findall(r"[a-z_]+", r["unless"])):
            add(r["action"], true | {n}, r["sid"])
        for n in set(re.findall(r"[a-z_]+", r["when"])) & set(names):
            add(r["action"], true ^ {n}, r["sid"])
    return [dict(q=f"Q{i + 1}", action=a, true=sorted(t), sids=sorted(s))
            for i, ((a, t), s) in enumerate(sorted(out.items(), key=lambda kv: (kv[0][0], sorted(kv[0][1]))))]


def mismatches(doc, rules, questions, answers):
    """Sentences to re-read: the reader's answer disagrees with what the extracted rules say in that situation."""
    flagged = set()
    for q in questions:
        values = {n: z3.BoolVal(n in q["true"]) for n in doc.situations}
        sub = [(doc.atoms[n], v) for n, v in values.items()]
        applying = [r for r in rules if r["action"] == q["action"]
                    and z3.is_true(z3.simplify(z3.substitute(r["cond"], *sub)))]
        expected = {r["force"] for r in applying}
        got = answers.get(q["q"], set())
        duties = ({"must", "not"} & expected) != ({"must", "not"} & got)
        omit = not ({"must", "not"} & expected) and ("neednot" in expected) != ("neednot" in got)
        if duties or omit:
            flagged |= {r["sid"] for r in applying} | set(q["sids"])
    return flagged


def implies(a, b):
    return not sat(a, z3.Not(b))


def judge(doc, rules, by_sentence=False):
    """Compare duties and permissions, keyed by (force, action) or (sentence, force, action), against the gold.
    A key is right when the extracted condition covers the required one and stays inside required-or-optional."""
    def keyed(rs):
        out = {}
        for r in rs:
            k = ((r["sid"],) if by_sentence else ()) + (r["force"], r["action"])
            out[k] = z3.Or(out[k], r["cond"]) if k in out else r["cond"]
        return out

    g, o, e = keyed(doc.gold_rules), keyed(doc.optional), keyed(rules)
    no = z3.BoolVal(False)
    # per sentence, a rule filed under the sentence that limits it is still correct overall
    anywhere = {k: v for k, v in ((k, z3.Or(*[r["cond"] for r in doc.gold_rules + doc.optional
                                               if (r["force"], r["action"]) == k[-2:]] or [no])) for k in e)}
    right = {k for k in g if k in e and implies(g[k], e[k]) and implies(e[k], z3.Or(g[k], o.get(k, no)))}
    wrong = {k for k in g if k not in right}
    wrong |= {k for k in e if k not in g and not implies(e[k], anywhere[k] if by_sentence else o.get(k, no))}
    return right, wrong, set(g)


def score_hard(doc, rules, links, gold_links):
    right, wrong, gold_keys = judge(doc, rules)
    need = clashes(doc, doc.gold_rules, gold_links)
    allow = clashes(doc, doc.gold_rules + doc.optional, gold_links)
    found = clashes(doc, rules, [(a, b) for a, b, _ in links])
    cited = clashes(doc, rules, [(a, b) for a, b, basis in links if basis in doc.sentences])
    return dict(meaning_right=len(right), meaning_gold=len(gold_keys), meaning_wrong_or_extra=len(wrong),
                clash_found=len(need & found), clash_gold=len(need), clash_false=len(found - allow - need),
                cited_found=len(need & cited), cited_false=len(cited - allow - need))
