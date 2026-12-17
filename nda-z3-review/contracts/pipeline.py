"""Haiku at low effort (standing in for a local Inkling 2 Mini) extracts literal statements onto a fixed catalog of
contract variables; Z3 finds the statements that cannot all hold; Haiku-low then judges only whether the conflicting
clauses can apply to the same situation, and a dismissal must quote the words that separate them.

  roles(text)            -> {"A": ..., "B": ...}      one call per document
  extract(text, roles)   -> statements                 one call per chunk, cached by chunk hash
  conflicts(statements)  -> Z3 conflicts               unsat cores, plus scenarios for percentage-of statements
  judge(conflict, text)  -> verdict                    one call per conflict
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path

import z3

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from extract import _first_json_object, claude_call  # noqa: E402
from schema import _norm, quote_in  # noqa: E402

sys.path.insert(0, str(HERE))
from catalog import ACTIONS, DISPUTE_CLASSES, DURATIONS, NUMBERS, catalog_text, known  # noqa: E402

import os
os.environ.setdefault("NDA_CLAUDE_EFFORT", "low")   # this pipeline is Haiku at low effort; a script that forgets the
                                                    # variable must not run at Haiku's default effort
MODEL = "haiku"
SYSTEM = "You record what contract text says, literally, as JSON. You never interpret or reconcile. Output only JSON."
CACHE = HERE / "cache"
PROMPT_VERSION = "v1"
JUDGE_VERSION = "j2"
# Cache entries carry meta.effort_ran; entries made before it existed were moved to superseded/ on 2026-12-16.

ROLES_PROMPT = """Name the two parties of this contract by role.
A = the party that provides the product, licence, platform, service or brand (licensor, provider, company, seller,
manufacturer, franchisor, the operator of a website or app).
B = the other party (licensee, customer, user, distributor, reseller, franchisee, affiliate, sponsor).
Return {{"A": "<name and role as the text uses it>", "B": "<name and role>"}}.

TEXT:
<<<
{text}
>>>"""

EXTRACT_PROMPT = """Record what each sentence of this contract excerpt commits the parties to, mapped onto the variables listed below.
Parties: A = {A}. B = {B}.

Rules:
- Record each sentence on its own and literally. Do not reconcile it with other parts of the contract, and do not add
  any exception or condition that the sentence itself does not state.
- "exception": the sentence's own exception words copied verbatim ("except ...", "unless ...", "notwithstanding ..."), else "".
- "condition": the sentence's own condition words copied verbatim ("if ...", "upon ...", "in the event ..."), else "".
- "party": who the statement binds or benefits: "A", "B", or "both" (either party, each party, the parties).
- kind "duration": "value" and "unit" (days, business days, weeks, months, years); "op" is "=" for a stated period,
  ">=" for "at least / no less than", "<=" for "within / no later than / up to / no more than".
- kind "number": "value", "unit", "op" as above. If the number is a percentage of another listed number, add "of": "<var>".
- kind "modal": "modality" is "required", "allowed" or "prohibited".
- kind "forum": "venue" as written ("courts of New Castle County, Delaware", "binding arbitration", "any small claims
  court in the United States", "any court of competent jurisdiction") and "exclusive": true if the text says
  exclusively / only / no other court. A sentence covering several dispute classes gives one statement per class.
- A sentence that states a number, period, permission or prohibition not in the list: var "other:<short_snake_case>".
- "quote": the sentence copied verbatim, at most 300 characters.
Skip definitions, headings, recitals and signature blocks. Return {{"statements": [{{"var": ..., "kind": ..., "party": ...,
"op": ..., "value": ..., "unit": ..., "of": ..., "modality": ..., "venue": ..., "exclusive": ..., "condition": ...,
"exception": ..., "quote": ...}}]}} with only the fields that apply.

VARIABLES:
{catalog}

EXCERPT:
<<<
{chunk}
>>>"""

JUDGE_PROMPT = """A solver read summaries of these clauses of "{doc}" and found that they cannot all be followed at once{scenario}.

{clauses}

Read each clause and its context, then pick one verdict:
- "extraction_error": a summary does not match its clause (wrong number, wrong subject, permission read as prohibition),
  so the clauses themselves do not disagree.
- "different_situations": the summaries are right, but the clauses never apply at the same time: different products,
  payments, periods, parties, conditions or exceptions. Copy verbatim, in "separating_quotes", the words of the contract
  that show the difference (one short quote per clause is fine). Every quote is checked against the contract.
- "conflict": the summaries are right and there is a situation in which both clauses apply and following one breaks the
  other. Two clauses that say the same thing about the same subject with different numbers, or one that allows what
  another forbids, are a conflict.
Return {{"verdict": "conflict" | "different_situations" | "extraction_error", "separating_quotes": ["..."], "reason": "one sentence"}}."""

DAYS = {"day": 1, "days": 1, "calendar day": 1, "calendar days": 1, "business day": 1.4, "business days": 1.4,
        "working day": 1.4, "working days": 1.4, "week": 7, "weeks": 7, "month": 30.4375, "months": 30.4375, "year": 365.25,
        "years": 365.25}


# ------------------------------------------------------------------ model calls

def _cached(key: str, fn):
    CACHE.mkdir(exist_ok=True)
    path = CACHE / (hashlib.sha256(key.encode()).hexdigest()[:24] + ".json")
    if path.exists():
        return json.loads(path.read_text())
    out = fn()
    path.write_text(json.dumps(out))
    return out


def roles(text: str) -> dict:
    def call():
        out, meta = claude_call(ROLES_PROMPT.format(text=text[:5000]), MODEL, SYSTEM)
        return {"roles": _first_json_object(out), "meta": meta}
    return _cached("roles" + PROMPT_VERSION + text[:5000], call)


def chunks(text: str, size: int = 6000) -> list[str]:
    paras = [p for p in re.split(r"\n\s*\n|\n(?=\s*(?:\d+(?:\.\d+)*|[A-Z]\.|\([a-z0-9]+\))\s)", text) if p.strip()]
    out, cur = [], ""
    for p in paras:
        while len(p) > size:                       # a paragraph longer than a chunk: cut at a sentence end
            cut = p.rfind(". ", 0, size)
            cut = cut + 1 if cut > size // 2 else size
            if cur:
                out.append(cur); cur = ""
            out.append(p[:cut]); p = p[cut:]
        if len(cur) + len(p) > size and cur:
            out.append(cur); cur = ""
        cur += p + "\n\n"
    return out + ([cur] if cur.strip() else [])


def _near(text_norm: str, quote: str, phrase: str, width: int = 400) -> bool:
    """The phrase occurs within `width` characters of the quote: an exception or condition must belong to it."""
    q = _norm(quote)[:60]
    i = text_norm.find(q)
    if i < 0:
        return False
    return _norm(phrase) in text_norm[max(0, i - width): i + len(_norm(quote)) + width]


def extract_chunk(chunk: str, rl: dict) -> dict:
    def call():
        prompt = EXTRACT_PROMPT.format(A=rl.get("A", "A"), B=rl.get("B", "B"), catalog=catalog_text(), chunk=chunk)
        try:
            out, meta = claude_call(prompt, MODEL, SYSTEM)
            return {"statements": _first_json_object(out).get("statements", []), "meta": meta}
        except Exception as e:  # noqa: BLE001 - recorded; a failed chunk is visible in the stats
            return {"statements": [], "meta": {"error": str(e)[:300]}}
    return _cached("extract" + PROMPT_VERSION + json.dumps(rl, sort_keys=True) + chunk, call)


def validate(raw: list[dict], text: str) -> tuple[list[dict], dict]:
    norm = _norm(text)
    keep, why = [], {"quote": 0, "var": 0, "value": 0, "exception_cleared": 0, "condition_cleared": 0}
    for s in raw:
        if not isinstance(s, dict) or not quote_in(s.get("quote", ""), norm):
            why["quote"] += 1; continue
        var, kind = s.get("var", ""), s.get("kind")
        if not known(var) or kind not in ("duration", "number", "modal", "forum"):
            why["var"] += 1; continue
        if kind in ("duration", "number"):
            try:
                s["value"] = float(str(s.get("value")).replace(",", "").replace("$", ""))
            except ValueError:
                why["value"] += 1; continue
        if kind == "modal" and s.get("modality") not in ("required", "allowed", "prohibited"):
            why["value"] += 1; continue
        if kind == "forum" and not s.get("venue"):
            why["value"] += 1; continue
        for f in ("exception", "condition"):
            if s.get(f) and not _near(norm, s["quote"], s[f]):
                s[f] = ""; why[f + "_cleared"] += 1   # an exception the text does not state there is dropped
        s["party"] = s.get("party") if s.get("party") in ("A", "B", "both") else "both"
        keep.append(s)
    return keep, why


def skeleton(quote: str) -> str:
    q = _norm(quote)
    q = re.sub(r"\b(?:(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|"
               r"sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|"
               r"thousand|million)(?:[\s-]+(?:and[\s-]+)?|\b))+", "# ", q)
    q = re.sub(r"\d+(?:[.,]\d+)*", "#", q)
    q = re.sub(r"\b(not|no|may|shall|will|must|can|cannot|should)\b", "", q)
    return re.sub(r"\W+", " ", q).strip()


NEG_WORDS = re.compile(r"\b(not|no|never|neither|nor)\b")


def _sentence_at(flat_lower: str, i: int, n: int) -> tuple[int, str]:
    a = max(flat_lower.rfind(". ", 0, i + 1), flat_lower.rfind("; ", 0, i + 1), -2) + 2
    b = flat_lower.find(". ", i + n)
    b = len(flat_lower) if b < 0 else b + 1
    return a, flat_lower[a:b]


def _fits(s: dict | None, sentence: str) -> bool:
    """The sentence states the statement's own value or modality (used to pick among repeated openings)."""
    if not s:
        return True
    if s.get("kind") in ("duration", "number"):
        v = s.get("value")
        nums = {float(x.replace(",", "")) for x in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", sentence)}
        return v in nums if nums else True
    if s.get("kind") == "modal":
        return bool(NEG_WORDS.search(sentence)) == (s.get("modality") == "prohibited")
    return True


def sentence_of(flat_lower: str, quote: str, s: dict | None = None) -> tuple[int, str]:
    """The whole contract sentence a quote comes from, and where it starts: two quotes of different length from the
    same sentence then compare equal. A quote whose opening occurs more than once (a clause repeated with another
    number) goes to the occurrence that states the statement's own value or modality."""
    q = " ".join(quote.split()).lower().strip(" .")
    for probe in (q, q[:60]):
        hits = [m.start() for m in re.finditer(re.escape(probe), flat_lower)]
        if hits:
            cands = [_sentence_at(flat_lower, i, len(probe)) for i in hits]
            return next((c for c in cands if _fits(s, c[1])), cands[0])
    return -1, quote


def _sent(s: dict) -> str:
    return s.get("sentence") or s["quote"]


def sentence_groups(stmts: list[dict], min_prefix: int = 60) -> dict[str, str]:
    """Statement id -> group of sentences that are the same apart from numbers, negation and modal verb. A sentence
    whose skeleton is contained in another's joins it (a copy cut short at an abbreviation, or a sentence that
    the splitter ran together with a heading or the clause before it)."""
    sk = {s["id"]: skeleton(_sent(s)) for s in stmts}
    reps: list[str] = []
    rep_of = {}
    for k in sorted(set(sk.values()), key=len, reverse=True):
        r = next((r for r in reps if len(k) >= min_prefix and k in r), None)
        if r is None:
            reps.append(k); r = k
        rep_of[k] = r
    return {i: hashlib.sha1(rep_of[k].encode()).hexdigest()[:6] if len(k) >= 25 else "short:" + i
            for i, k in sk.items()}


def _slot(s: dict) -> str:
    """Which part of its sentence a statement is about: the n-th number of the sentence, its modal, or its forum."""
    if s["kind"] in ("duration", "number"):
        nums = [float(x.replace(",", "")) for x in re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", _sent(s))]
        if s["value"] in nums:
            return "n%d" % nums.index(s["value"])
        return "v:" + s["var"]
    return s["kind"] + ":" + (s["var"] if s["kind"] == "forum" or not s["var"].startswith("other:") else "")


def align(stmts: list[dict]) -> int:
    """Statements about the same part of the same sentence (in any copy of it) get one variable: the catalog variable
    if any copy got one, else other@<sentence group>#<slot>. Haiku's own other:* names differ between copies, and items
    of a list (contract years, products) are different sentences, so they stay apart. Returns how many were re-keyed."""
    g = sentence_groups(stmts)
    by_slot: dict[tuple, list[dict]] = {}
    for s in stmts:
        s["group"] = g[s["id"]]
        kind = "quantity" if s["kind"] in ("duration", "number") else s["kind"]   # Haiku labels "12 months" either way
        by_slot.setdefault((s["group"], kind, _slot(s)), []).append(s)
    moved = 0
    for (gid, kind, slot), ss in by_slot.items():
        cat = sorted({s["var"] for s in ss if not s["var"].startswith("other:")})
        for s in ss:
            if cat:
                new = cat[0] if s["var"].startswith("other:") or s["var"] not in cat else s["var"]
            else:
                new = f"other@{gid}#{slot}"
            if new != s["var"]:
                s["orig_var"] = s.get("orig_var", s["var"]); s["var"] = new; moved += 1
    return moved


def document(text: str) -> dict:
    rl = roles(text)
    stmts, metas = [], [rl["meta"]]
    for ci, ch in enumerate(chunks(text)):
        r = extract_chunk(ch, rl["roles"])
        metas.append(r["meta"])
        for s in r["statements"]:
            if isinstance(s, dict):
                s["chunk"] = ci
                stmts.append(s)
    kept, why = validate(stmts, text)
    for i, s in enumerate(kept):
        s["id"] = f"s{i}"
    flat = " ".join(text.split()).lower()
    for s in kept:
        s["sent_at"], s["sentence"] = sentence_of(flat, s["quote"], s)
    moved = align(kept)
    return {"roles": rl["roles"], "statements": kept, "stats": {"raw": len(stmts), "kept": len(kept), "dropped": why,
            "aligned": moved}, "metas": metas}


# ------------------------------------------------------------------ Z3

def _days(s: dict) -> float | None:
    u = str(s.get("unit") or "").lower().strip()
    if s["kind"] == "duration" or u in DAYS:
        return s["value"] * DAYS[u] if u in DAYS else None
    if "per year" in u or "annual" in u or "per annum" in u:
        return s["value"] / 12                                  # interest: stored per month
    return s["value"]


VENUE_STOP = {"the", "of", "in", "and", "or", "for", "located", "court", "courts", "state", "federal", "competent",
              "jurisdiction", "a", "any", "its", "such", "applicable", "sitting", "having", "county's", "city"}


def venue_token(v: str) -> str:
    t = _norm(v)
    if "arbitrat" in t:
        return "arbitration"
    if "small claims" in t and ("any" in t or "united states" in t):
        return "court:anywhere"
    if re.search(r"\bany (state or federal |federal or state )?court\b|court of competent jurisdiction", t) and not \
            re.search(r"located in|of the state of|county", t):
        return "court:anywhere"
    words = sorted(w for w in re.findall(r"[a-z]+", t) if w not in VENUE_STOP)
    return "court:" + " ".join(words) if words else "court:unspecified"


def _merge_venues(tokens: set[str]) -> dict[str, str]:
    """A venue whose words contain another's is the same place, more specifically named."""
    rep = {}
    courts = sorted((t for t in tokens if t.startswith("court:") and t not in ("court:anywhere", "court:unspecified")),
                    key=len)
    for t in tokens:
        rep[t] = t
    for t in courts:
        w = set(t[6:].split())
        for u in courts:
            if u != t and set(u[6:].split()) <= w:
                rep[t] = rep[u]
                break
    return rep


class Model:
    def __init__(self, stmts: list[dict]):
        self.stmts = {s["id"]: s for s in stmts}
        self.vars: dict[str, z3.ExprRef] = {}
        self.cons: dict[str, z3.BoolRef] = {}
        venues = {venue_token(s["venue"]) for s in stmts if s["kind"] == "forum"}
        self.rep = _merge_venues(venues | {"court:anywhere"})
        self.all_venues = set(self.rep.values()) | {"court:elsewhere"}
        for s in stmts:
            c = self._constraint(s)
            if c is not None:
                self.cons[s["id"]] = c

    def real(self, name):
        if name not in self.vars:
            self.vars[name] = z3.Real(name)
        return self.vars[name]

    def boolean(self, name):
        if name not in self.vars:
            self.vars[name] = z3.Bool(name)
        return self.vars[name]

    def _parties(self, s):
        return ["A", "B"] if s["party"] == "both" else [s["party"]]

    def _constraint(self, s):
        out = []
        for p in self._parties(s):
            key = f"{s['var']}[{p}]"
            if s["kind"] in ("duration", "number"):
                v = _days(s)
                if v is None:
                    return None
                x, lo, hi = self.real(key), self.real("lo:" + key), self.real("hi:" + key)
                op = s.get("op") or "="
                if s.get("of"):
                    other = self.real(f"{s['of']}[{p}]")
                    out.append(x == z3.RealVal(str(v / 100)) * other)
                    continue
                val = z3.RealVal(str(round(v, 6)))
                if op in ("=", "=="):
                    out += [x == val, lo == val, hi == val]
                elif op in (">=", ">"):
                    out += [x >= val, lo == val]
                elif op in ("<=", "<"):
                    out += [x <= val, hi == val]
                out += [lo <= x, x <= hi]
            elif s["kind"] == "modal":
                allowed = self.boolean("allowed:" + key)
                out.append(allowed if s["modality"] in ("allowed", "required") else z3.Not(allowed))
            elif s["kind"] == "forum":
                t = self.rep.get(venue_token(s["venue"]), venue_token(s["venue"]))
                cls = s["var"]                          # forum.<class>; party does not split forums
                if t == "court:anywhere":
                    out.append(self.boolean(f"venue:{cls}:court:elsewhere"))
                elif s.get("exclusive"):
                    out.append(self.boolean(f"venue:{cls}:{t}"))
                    out += [z3.Not(self.boolean(f"venue:{cls}:{u}")) for u in self.all_venues if u != t]
                else:
                    out.append(self.boolean(f"venue:{cls}:{t}"))
                break
        return z3.And(*out) if out else None

    def solver(self, active: list[str]) -> z3.Solver:
        s = z3.Solver()
        s.set("core.minimize", True)
        for sid in active:
            s.assert_and_track(self.cons[sid], z3.Bool("t_" + sid))
        return s

    def cores(self, active: list[str], limit: int = 60) -> list[list[str]]:
        """Minimal conflicting sets among `active`, peeled one at a time."""
        found, live = [], [a for a in active if a in self.cons]
        while live and len(found) < limit:
            s = self.solver(live)
            if s.check() != z3.unsat:
                break
            core = [str(b)[2:] for b in s.unsat_core()]
            if not core:
                break
            found.append(core)
            live = [a for a in live if a not in core]
        return found

    def scenario(self, ids: list[str]) -> dict | None:
        """For statements that set a number as a percentage of another, unset one (a situation variable such as the
        total number of batches): is there a value of it under which the statements cannot all hold?"""
        group = [self.stmts[i] for i in ids if i in self.cons]
        situation = {f"{s['of']}[{p}]" for s in group if s.get("of") for p in self._parties(s)}
        situation -= {f"{s['var']}[{p}]" for s in group if not s.get("of") for p in self._parties(s)}
        if not situation:
            return None
        S = [self.real(n) for n in situation]
        params = [v for n, v in self.vars.items() if n not in situation and isinstance(v, z3.ArithRef)]
        phi = z3.And(*[self.cons[s["id"]] for s in group])
        solver = z3.Solver()
        solver.add(*[x >= 1 for x in S], *[x == z3.ToInt(x) for x in S])
        # A witness where every percentage-of works out to a whole count ("10% of 20 batches" = 2), not a fraction a
        # reader would dismiss: try that first, and fall back to any witness.
        whole = []
        for s in group:
            if s.get("of"):
                for p in self._parties(s):
                    t = z3.RealVal(str(_days(s) / 100)) * self.real(f"{s['of']}[{p}]")
                    whole.append(t == z3.ToInt(t))
        solver.add(z3.ForAll(params, z3.Not(phi)) if params else z3.Not(phi))
        solver.push(); solver.add(*whole)
        if solver.check() != z3.sat:
            solver.pop()
            if solver.check() != z3.sat:
                return None
        m = solver.model()
        return {str(x): str(m.eval(x)) for x in S}


def _one_sentence(core: list[str], by_id: dict) -> bool:
    """All statements of the core come from one sentence, and they are two readings of the same words rather than two
    parts of it. Numbers on a catalog variable taken from different places in one sentence ("only one batch at a time"
    ... "10% of batches may proceed simultaneously") are two parts, and can conflict."""
    ss = [by_id[i] for i in core]
    if len({s.get("sent_at", -1) if s.get("sent_at", -1) >= 0 else _norm(s["quote"]) for s in ss}) != 1:
        return False
    parts = all(s["kind"] in ("duration", "number") and not s["var"].startswith("other") for s in ss) and \
        len({_slot(s) for s in ss}) == len(ss)
    return not parts


def _qual(s: dict) -> tuple[str, str]:
    return _norm(s.get("condition") or ""), _norm(s.get("exception") or "")


def conflicts(stmts: list[dict]) -> list[dict]:
    m = Model(stmts)
    by_id = {s["id"]: s for s in stmts}
    out, self_conflicts, seen = [], 0, set()
    plain = [s["id"] for s in stmts if not s.get("condition") and not s.get("exception")]

    def add(core, **kw):
        nonlocal self_conflicts
        if frozenset(core) in seen:
            return
        seen.add(frozenset(core))
        if _one_sentence(core, by_id):
            self_conflicts += 1
        else:
            out.append({"ids": core, **kw})
    for core in m.cores(plain):
        add(core, kind="general")
    # The same sentence apart from numbers, negation or modal verb describes the same situation by construction,
    # whatever condition or exception text the extractor copied for each copy: compare such statements directly.
    by_group = {}
    for s in stmts:
        by_group.setdefault(s.get("group") or skeleton(_sent(s)), []).append(s["id"])
    for gid, ids in by_group.items():
        if not str(gid).startswith("short:") and len(ids) > 1:
            for core in m.cores(ids):
                add(core, kind="same_sentence")
    # Statements under the same stated condition or exception must agree with each other (not with the general rule
    # they qualify).
    by_q = {}
    for s in stmts:
        if s.get("condition") or s.get("exception"):
            by_q.setdefault(_qual(s), []).append(s["id"])
    for q, ids in by_q.items():
        if len(ids) > 1:
            for core in m.cores(ids):
                add(core, kind="same_qualifier", qualifier=" / ".join(x for x in q if x))
    # A condition does not by itself make a different situation: "to the extent a dispute is not arbitrable" covers
    # small claims, which another clause also governs. Per variable, compare conditioned statements (not ones with an
    # exception, which yield by their own words) with the plain ones and with each other; the judge sees the conditions.
    by_var = {}
    for s in stmts:
        if not s.get("exception"):
            by_var.setdefault(s["var"], []).append(s["id"])
    for v, ids in by_var.items():
        if any(by_id[i].get("condition") for i in ids) and len(ids) > 1:
            for core in m.cores(ids, limit=10):
                if any(by_id[i].get("condition") for i in core) and len({_qual(by_id[i]) for i in core}) > 1:
                    add(core, kind="cross_condition")
    # Percentage-of statements: search for a situation in which they cannot all hold, among the plain statements and
    # within each shared qualifier.
    groups = [plain] + [ids for ids in by_q.values() if len(ids) > 1]
    for ov in {s["of"] for s in stmts if s.get("of")}:
        rel_vars = {t["var"] for t in stmts if t.get("of") == ov}
        for g in groups:
            related = [i for i in g if by_id[i].get("of") == ov or by_id[i]["var"] in rel_vars]
            if len(related) > 1 and frozenset(related) not in seen:
                sc = m.scenario(related)
                if sc:
                    seen.add(frozenset(related))
                    out.append({"kind": "scenario", "ids": related, "scenario": sc})
    conflicts.self_conflicts = self_conflicts      # readings of one sentence that disagree: extraction noise, counted
    return out


# ------------------------------------------------------------------ pairing by meaning
# The sentence-skeleton key in align() files a statement outside the catalog with near-copies of its sentence only.
# A clause restated in other words lands on another variable, and Z3 never compares the two. near_conflicts() pairs
# each such statement with its nearest statements by sentence embedding and tests each pair as one variable.
EMBED_MODEL = "BAAI/bge-small-en-v1.5"
_EMB, _EMB_CACHE = None, {}


def embed(texts: list[str]):
    """Unit-length sentence embeddings, cached on disk by text."""
    global _EMB
    import pickle
    import numpy as np
    f = CACHE / "emb_bge_small.pkl"
    if not _EMB_CACHE and f.exists():
        _EMB_CACHE.update(pickle.loads(f.read_bytes()))
    todo = [t for t in dict.fromkeys(texts) if t not in _EMB_CACHE]
    if todo:
        if _EMB is None:
            from sentence_transformers import SentenceTransformer
            _EMB = SentenceTransformer(EMBED_MODEL, device="cpu")
        for t, v in zip(todo, _EMB.encode(todo, normalize_embeddings=True, batch_size=32)):
            _EMB_CACHE[t] = v
        CACHE.mkdir(exist_ok=True)
        f.write_bytes(pickle.dumps(_EMB_CACHE))
    return np.array([_EMB_CACHE[t] for t in texts])


def _dimension(s: dict) -> str | None:
    """What a statement's value measures, so only comparable statements are paired: a period, a count or amount in
    one unit, or a permission."""
    if s["kind"] == "modal":
        return "modal"
    if s["kind"] in ("duration", "number") and not s.get("of") and isinstance(s.get("value"), (int, float)):
        u = str(s.get("unit") or "").lower().strip()
        if s["kind"] == "duration" or u in DAYS:
            return "days" if _days(s) is not None else None
        return "number:" + u.rstrip("s")
    return None


def near_conflicts(stmts: list[dict], k: int = 3, tau: float = 0.8) -> list[dict]:
    """Pairs of statements from different sentences, at least one outside the catalog, that are among each other's k
    nearest by sentence meaning (cosine >= tau), measure the same thing, bind an overlapping party and carry no
    exception: tested in Z3 as if they set one variable. Returns conflicts of kind "near"."""
    cand = [s for s in stmts if _dimension(s) and not s.get("exception")]
    if len(cand) < 2:
        return []
    E = embed([_sent(s) for s in cand])
    sim = E @ E.T
    pairs = set()
    for i, a in enumerate(cand):
        for j in sim[i].argsort()[::-1]:
            j = int(j)
            if len([p for p in pairs if i in p]) >= k or sim[i, j] < tau:
                break
            b = cand[j]
            if j == i or a.get("group") == b.get("group") or _dimension(a) != _dimension(b):
                continue
            if not (a["var"].startswith("other") or b["var"].startswith("other")) or a["var"] == b["var"]:
                continue
            if a["party"] != "both" and b["party"] != "both" and a["party"] != b["party"]:
                continue
            pairs.add(frozenset((i, j)))
    out = []
    for p in sorted(pairs, key=sorted):
        i, j = sorted(p)
        a, b = dict(cand[i]), dict(cand[j])
        a["var"] = b["var"] = f"near@{a['id']}~{b['id']}"
        if Model([a, b]).cores([a["id"], b["id"]], limit=1):
            out.append({"ids": [a["id"], b["id"]], "kind": "near", "similarity": round(float(sim[i, j]), 3)})
    return out


# ------------------------------------------------------------------ judge

def _ctx(text: str, quote: str, width: int = 350) -> str:
    flat = " ".join(text.split())
    q = " ".join(quote.split()).lower()
    i = flat.lower().find(q)                       # the whole quote, so a repeated opening finds the right sentence
    if i < 0:
        i = flat.lower().find(q[:60])
    return flat[max(0, i - width): i + len(quote) + width] if i >= 0 else quote


def describe(s: dict) -> str:
    if s["kind"] in ("duration", "number"):
        val = f"{s.get('op', '=')} {s['value']:g} {s.get('unit', '')}" + (f" of {s['of']}" if s.get("of") else "")
    elif s["kind"] == "modal":
        val = s["modality"]
    else:
        val = ("only " if s.get("exclusive") else "") + s["venue"]
    q = "".join(f"; {k}: {s[k]}" for k in ("condition", "exception") if s.get(k))
    return f"{s['var']} for party {s['party']}: {val}{q}"


def judge(conflict: dict, stmts: dict, text: str, doc: str) -> dict:
    cl = [stmts[i] for i in conflict["ids"]]
    clauses = "\n".join(f'{n + 1}. {describe(s)}\n   clause: "{s["quote"]}"\n   context: "...{_ctx(text, s["quote"])}..."'
                        for n, s in enumerate(cl))
    scen = ""
    if conflict.get("scenario"):
        scen = " when " + ", ".join(f"{k} = {v}" for k, v in conflict["scenario"].items())
    key = "judge" + JUDGE_VERSION + doc + clauses + scen

    def call():
        try:
            out, meta = claude_call(JUDGE_PROMPT.format(doc=doc, clauses=clauses, scenario=scen), MODEL, SYSTEM)
            return {**_first_json_object(out), "meta": meta}
        except Exception as e:  # noqa: BLE001
            return {"verdict": None, "reason": str(e)[:300], "meta": {}}
    v = _cached(key, call)
    v = dict(v)
    quotes = v.get("separating_quotes") or ([v["separating_quote"]] if v.get("separating_quote") else [])
    norm = _norm(text)
    if v.get("verdict") == "different_situations" and not (quotes and all(isinstance(q, str) and quote_in(q, norm)
                                                                       for q in quotes)):
        v["verdict"] = "conflict"            # a dismissal must quote the contract; an unsupported one is overruled
        v["overruled"] = True
    return v
