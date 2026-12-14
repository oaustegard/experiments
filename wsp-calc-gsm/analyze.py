#!/usr/bin/env python3
"""wsp-calc-gsm step 0 analysis: would a perfect calculator have changed the model's GSM8K answers?

Reads the generations gen_job.py saved (JSONL: idx, question, gold, generation) and reports

  (a) base accuracy: the model's own final answer against the reference;
  (b) oracle-router accuracy: every arithmetic equation the model wrote is re-evaluated exactly
      (Python Fractions), a wrong result is replaced by the right one, and the replacement is carried
      through every later equation that uses the wrong value and into the final answer;
  (c) each wrong answer split into arithmetic slip (at least one equation whose stated result is
      wrong for the operands as written) and wrong setup (every equation is right, the answer is not);
  plus how many of the emitted equations fall in each surface category ($ prefix, units, decimals,
  division, chained operations, ...), since Sah's in-weights trigger (arXiv 2611.26450) fires only on
  a bare `a op b =`.

    python3 analyze.py generations/*.jsonl --out results/step0.json
    python3 analyze.py --self-test          # 10-problem fixture plus extractor cases

The oracle is an offline carry-forward, not a re-generation: it assumes the model would have written
the same later steps had the calculator fixed an earlier one. README.md says what that leaves out.
"""
from __future__ import annotations

import argparse
import glob
import json
import random
import re
import sys
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
GATE_POINTS = 3.0   # logged before the run: stop if the oracle gain is under about 3 points

# ---------------------------------------------------------------- text normalisation

_LATEX = re.compile(r"\\(?:d?frac|times|cdot|div|text|mathrm|boxed|approx)")
_FRAC = re.compile(r"\\d?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}")
_WRAP = re.compile(r"\\(?:text|mathrm|mathbf|textbf|boxed)\s*\{([^{}]*)\}")
_UNIT_LETTERS = set("mgshlLMGHkKcC")   # single letters that are common units, not unknowns
_FILLER = {"about", "approximately", "roughly", "around", "only", "just", "exactly", "to"}
_WORD_OPS = {"x": "*", "plus": "+", "minus": "-", "times": "*"}


def normalise(line: str) -> tuple[str, int]:
    """One line of model output -> plain text the tokenizer reads, and its LaTeX level:
    0 none, 1 maths delimiters only (`$12 - 2 = 10$`), 2 LaTeX commands (`\\times`, `\\frac`, `\\text`)."""
    latex = 2 if _LATEX.search(line) else (1 if re.search(r"\\[(\[]", line) else 0)
    s = line.replace("{,}", ",").replace("\\$", "\x00")      # \$ is always currency
    if "$$" in s:
        s, latex = s.replace("$$", " "), max(latex, 1)
    # `$2 \div 2 = 1$` is inline maths, `$5 + $3 = $8` is money: a closing delimiter is never followed by a digit
    d = [m.start() for m in re.finditer(r"\$", s)]
    if d and len(d) % 2 == 0 and not any(re.match(r"\$\s?\d", s[p:p + 3]) for p in d[1::2]):
        s, latex = s.replace("$", " "), max(latex, 1)
    s = s.replace("\x00", "$")
    for _ in range(4):
        s2 = _WRAP.sub(lambda m: " " + m.group(1) + " ", s)
        s2 = _FRAC.sub(lambda m: f"(({m.group(1)})/({m.group(2)}))", s2)
        if s2 == s:
            break
        s = s2
    s = re.sub(r"\\times|\\cdot", "×", s)
    s = s.replace("\\div", "÷").replace("\\approx", "≈").replace("\\%", "%")
    s = re.sub(r"\\(?:left|right|quad|qquad|,|;|!| )", " ", s)
    s = re.sub(r"\\[()\[\]]", " ", s)
    s = s.replace("**", "").replace("__", "").replace("`", "")
    s = re.sub(r"\(\s*([A-Za-z][A-Za-z '’/-]*)\)", r" \1 ", s)   # `2 (blue) + 1 (white)`: a label, read as a unit
    s = re.sub(r"^\s*(?:[*+•]|-(?=\s))\s*", "", s)           # bullet
    s = re.sub(r"^\s*\(?\d{1,2}[.)]\s+", "", s)               # list numbering
    s = re.sub(r"(?i)\bdivided by\b", "/", s)
    s = re.sub(r"(?i)\bmultiplied by\b", "*", s)
    return s, latex


# ---------------------------------------------------------------- tokens

_TOK = re.compile(r"""
    (?P<num>(?P<cur>[$£€]\s?)?(?P<digits>\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?P<pct>\s?%)?)
  | (?P<word>(?:(?<=\d)-(?=[A-Za-z]{2}))?[A-Za-z][A-Za-z'’]*(?:[-/][A-Za-z]+)*)
  | (?P<cmp><=|>=|=>|!=|==|≤|≥|≠)
  | (?P<eq>=|≈)
  | (?P<op>[+\-*/^×·∗÷−–])
  | (?P<lp>[(\[])
  | (?P<rp>[)\]])
  | (?P<punct>\S)
""", re.X)
_OPMAP = {"×": "*", "·": "*", "∗": "*", "÷": "/", "−": "-", "–": "-"}


class Tok:
    __slots__ = ("kind", "text", "start", "end", "val", "cur", "pct", "dec", "comma", "unit", "op", "odd_op", "approx", "var")

    def __init__(self, kind, text, start, end):
        self.kind, self.text, self.start, self.end = kind, text, start, end
        self.val = None
        self.cur = self.pct = self.comma = self.unit = self.odd_op = self.approx = self.var = False
        self.dec = 0
        self.op = None

    def __repr__(self):
        return f"{self.kind}:{self.text}"


def tokenize(s: str) -> list[Tok]:
    toks = []
    for m in _TOK.finditer(s):
        kind = m.lastgroup
        if kind in ("cur", "digits", "pct"):
            kind = "num"
        t = Tok(kind, m.group(0), m.start(), m.end())
        if kind == "num":
            d = m.group("digits")
            t.cur, t.pct, t.comma = bool(m.group("cur")), bool(m.group("pct")), "," in d
            d = d.replace(",", "")
            t.dec = len(d.split(".")[1]) if "." in d else 0
            t.val = Fraction(d)
        elif kind == "op":
            t.op = _OPMAP.get(t.text, t.text)
            t.odd_op = t.text in _OPMAP and t.text not in "−–"
        elif kind == "eq":
            t.approx = t.text == "≈"
        elif kind == "cmp":
            t.kind = "punct"
        if kind == "lp" and toks and toks[-1].kind in ("num", "rp") and toks[-1].end == t.start:
            star = Tok("op", "", t.start, t.start)      # `2(3)`: implicit multiplication
            star.op, star.odd_op = "*", True
            toks.append(star)
        toks.append(t)
    return _units(_word_ops(toks))


def _word_ops(toks: list[Tok]) -> list[Tok]:
    """`5 x 3`, `5 plus 3`, `20% of 50`: a word standing for an operator between two quantities."""
    out = []
    for i, t in enumerate(toks):
        if t.kind == "word":
            low = t.text.lower()
            nxt = toks[i + 1] if i + 1 < len(toks) else None
            nxt_ok = nxt is not None and nxt.kind in ("num", "lp")
            j, back = len(out) - 1, 0
            while j >= 0 and out[j].kind == "word" and back < 3:
                j, back = j - 1, back + 1
            prev = out[j] if j >= 0 else None
            prev_ok = prev is not None and prev.kind in ("num", "rp")
            if low in _WORD_OPS and prev_ok and nxt_ok:
                t.kind, t.op, t.odd_op = "op", _WORD_OPS[low], True
            elif low == "of" and back == 0 and prev_ok and prev.kind == "num" and prev.pct and nxt_ok:
                t.kind, t.op, t.odd_op = "op", "*", True
            elif low in _FILLER and out and out[-1].kind == "eq":
                continue
        out.append(t)
    return out


def _units(toks: list[Tok]) -> list[Tok]:
    """Drop up to three words that directly follow a quantity (`3 dozen`, `60 miles per hour`)."""
    out, i = [], 0
    while i < len(toks):
        t = toks[i]
        out.append(t)
        i += 1
        if t.kind in ("num", "rp"):
            j = i
            while j < len(toks) and toks[j].kind == "word":
                j += 1
            glued_letter = j > i and len(toks[i].text) == 1 and toks[i].start == t.end   # `4x`, `2g`: a variable
            if 0 < j - i <= 3 and not glued_letter:
                t.unit = True
                if j - i == 1 and len(toks[i].text) == 1 and toks[i].text not in _UNIT_LETTERS:
                    t.var = True          # `75 b`: a single letter that is no common unit is an unknown
                i = j
    for k, t in enumerate(out):           # a letter left beside a number, bracket or operator: `2S`, `\\times V`
        if t.kind == "word" and len(t.text) == 1 and t.text.isalpha() and t.text.lower() not in ("a", "i"):
            near = [out[k - 1] if k else None, out[k + 1] if k + 1 < len(out) else None]
            if any(n is not None and n.kind in ("num", "rp", "lp", "op") for n in near):
                t.var = True
    return out


# ---------------------------------------------------------------- expressions

def _parse(toks, i):
    """Longest arithmetic expression starting at toks[i]. Returns (node, next index) or None."""
    def atom(i):
        if i < len(toks) and toks[i].kind == "num":
            return ("num", toks[i]), i + 1
        if i < len(toks) and toks[i].kind == "lp":
            r = expr(i + 1)
            if r and r[1] < len(toks) and toks[r[1]].kind == "rp":
                node = ("par", r[0], toks[r[1]], toks[i])
                return node, r[1] + 1
        return None

    def unary(i):
        if i < len(toks) and toks[i].kind == "op" and toks[i].op == "-":
            r = unary(i + 1)
            return (("neg", r[0], toks[i]), r[1]) if r else None
        r = atom(i)
        if r and r[1] < len(toks) and toks[r[1]].kind == "op" and toks[r[1]].op == "^":
            e = unary(r[1] + 1)
            if e:
                return ("bin", toks[r[1]], r[0], e[0]), e[1]
        return r

    def chain(i, sub, ops):
        r = sub(i)
        if not r:
            return None
        node, i = r
        while i < len(toks) and toks[i].kind == "op" and toks[i].op in ops:
            nxt = sub(i + 1)
            if not nxt:
                break
            node, i = ("bin", toks[i], node, nxt[0]), nxt[1]
        return node, i

    def term(i):
        return chain(i, unary, "*/")

    def expr(i):
        return chain(i, term, "+-")

    return expr(i)


def walk(node):
    yield node
    if node[0] == "bin":
        yield from walk(node[2])
        yield from walk(node[3])
    elif node[0] in ("neg", "par"):
        yield from walk(node[1])


def n_ops(node) -> int:
    return sum(1 for n in walk(node) if n[0] == "bin")


def bare(node):
    """The number token if the node is a single (possibly negated or parenthesised) number."""
    while node[0] == "par":
        node = node[1]
    if node[0] == "num":
        return node[1], 1
    if node[0] == "neg" and node[1][0] == "num":
        return node[1][1], -1
    return None


def ev(node, pct_div=True, sub=None):
    """Exact value, or None (division by zero, absurd power). `sub` maps a wrong value to its correction."""
    k = node[0]
    if k == "num":
        v = node[1].val
        if sub and v in sub:
            v = sub[v]
        return v / 100 if (node[1].pct and pct_div) else v
    if k == "par":
        return ev(node[1], pct_div, sub)
    if k == "neg":
        v = ev(node[1], pct_div, sub)
        return None if v is None else -v
    a, b = ev(node[2], pct_div, sub), ev(node[3], pct_div, sub)
    if a is None or b is None:
        return None
    op = node[1].op
    if op == "+":
        return a + b
    if op == "-":
        return a - b
    if op == "*":
        return a * b
    if op == "/":
        return None if b == 0 else a / b
    if op == "^":
        if b.denominator != 1 or abs(b) > 64 or (a == 0 and b < 0):
            return None
        return a ** int(b)
    return None


def has_pct(node) -> bool:
    return any(n[0] == "num" and n[1].pct for n in walk(node))


def values(node, sub=None):
    """Candidate values of a node: percent as a fraction first, then as a plain number."""
    vs = [ev(node, True, sub)]
    if has_pct(node):
        vs.append(ev(node, False, sub))
    return [v for v in vs if v is not None]


def compare(true: Fraction, stated: Fraction, dec: int, lenient0: bool) -> str | None:
    """'exact', 'rounded' (stated is the true value rounded or truncated to its own precision), or None."""
    if true == stated:
        return "exact"
    tol = Fraction(1, 10 ** dec)
    if dec == 0 and not lenient0:
        return None
    if abs(true - stated) <= tol / 2 or abs(true - stated) < tol:
        return "rounded"
    return None


def check(lhs, rhs, approx=False, sub=None):
    """Does expression `lhs` equal `rhs` (a bare number or another expression)? -> (verdict, true, stated).

    verdict: exact | rounded | slip | None (not evaluable). `true` is the value the calculator returns.
    """
    lv = values(lhs, sub)
    if not lv:
        return None, None, None
    b = bare(rhs)
    if b:
        tok, sign = b
        sv = [sign * (tok.val / 100), sign * tok.val] if tok.pct else [sign * tok.val]
        lenient0 = approx or any(n[0] == "bin" and n[1].op == "/" for n in walk(lhs))
        best = None
        for t in lv:
            for s in sv:
                dec = tok.dec + (2 if (tok.pct and s != sign * tok.val) else 0)
                c = compare(t, s, dec, lenient0)
                if c == "exact":
                    return "exact", t, s
                if c and not best:
                    best = (c, t, s)
        if best:
            return best
        s = sv[-1]
        t = min(lv, key=lambda v: abs(v - s))
        return "slip", t, s
    rv = values(rhs)
    if not rv:
        return None, None, None
    for t in lv:
        if t in rv:
            return "exact", t, t
    t, s = lv[0], rv[0]
    if any(n[0] == "num" and n[1].dec for n in walk(rhs)) and s != 0 and abs(t - s) / abs(s) <= Fraction(1, 200):
        return "rounded", t, s
    return "slip", t, s


# ---------------------------------------------------------------- equations

CATEGORIES = ["dollar_prefix", "units", "decimals", "division", "chained_ops", "chained_equality", "parentheses",
              "percent", "thousands_comma", "latex", "word_or_unicode_operator", "negative", "multi_line",
              "sah_proxy", "sah_proxy_ignoring_math_delimiters"]


def categories(lhs, rhs, chain_len: int, first: bool, latex: int, multiline: bool = False) -> list[str]:
    nodes = list(walk(lhs)) + list(walk(rhs))
    nums = [n[1] for n in nodes if n[0] == "num"]
    ops = [n[1] for n in nodes if n[0] == "bin"]
    cats = set()
    if any(t.cur for t in nums):
        cats.add("dollar_prefix")
    if any(t.unit for t in nums) or any(n[0] == "par" and n[2].unit for n in nodes):
        cats.add("units")
    if any(t.dec for t in nums):
        cats.add("decimals")
    if any(t.op == "/" for t in ops):
        cats.add("division")
    if n_ops(lhs) >= 2:
        cats.add("chained_ops")
    if chain_len >= 3:
        cats.add("chained_equality")
    if any(n[0] == "par" for n in nodes):
        cats.add("parentheses")
    if any(t.pct for t in nums):
        cats.add("percent")
    if any(t.comma for t in nums):
        cats.add("thousands_comma")
    if latex:
        cats.add("latex")
    if any(t.odd_op for t in ops):
        cats.add("word_or_unicode_operator")
    lv = ev(lhs)
    if any(n[0] == "neg" for n in nodes) or (lv is not None and lv < 0):
        cats.add("negative")
    # Proxy for the form Sah's trigger accepts: the first thing on its chain, `a op b = c`, two plain
    # non-negative integers of at most 6 digits, ASCII + - or *, nothing attached to either operand.
    plain = lambda t: not (t.cur or t.pct or t.dec or t.comma or t.unit) and t.val < 10 ** 6  # noqa: E731
    if multiline:
        cats.add("multi_line")
    if (first and chain_len == 2 and latex < 2 and not multiline and lhs[0] == "bin" and lhs[2][0] == "num" and lhs[3][0] == "num"
            and lhs[1].op in "+-*" and not lhs[1].odd_op and plain(lhs[2][1]) and plain(lhs[3][1])
            and bare(rhs) and rhs[0] != "par"):
        cats.add("sah_proxy_ignoring_math_delimiters")
        if not latex:
            cats.add("sah_proxy")
    return [c for c in CATEGORIES if c in cats]


def _split(toks):
    segs, eqs, cur = [], [], []
    for t in toks:
        if t.kind == "eq":
            segs.append(cur)
            eqs.append(t)
            cur = []
        else:
            cur.append(t)
    segs.append(cur)
    return segs, eqs


def extract_line(raw: str, line_no: int = 0):
    """Chains of equal expressions on one line.

    Returns (chains, closers, n_eq_signs, n_eq_signs_used). A chain is {"exprs": [node...], "approx",
    "text", "latex", "trimmed", "label", ...}; consecutive exprs were joined by `=` in the text. A closer
    is a `label = number` with no arithmetic on the line; audit() pairs it with an earlier
    `label = expression` that stated no result (`Remaining eggs = 16 - 7` / `Remaining eggs = 9`).
    """
    s, latex = normalise(raw)
    toks = tokenize(s)
    segs, eqs = _split(toks)
    if not eqs:
        return [], [], 0, 0

    def label(i):
        return re.sub(r"[^a-z0-9]", "", s[(eqs[i - 1].end if i else 0):eqs[i].start].lower())

    pref, whole, suff = [], [], []
    for seg in segs:
        if any(t.var for t in seg):          # `45 + 5 = 2S`: an equation with an unknown has no value to audit
            pref.append(None)
            whole.append(False)
            suff.append([])
            continue
        p = _parse(seg, 0) if seg else None
        if p and p[1] < len(seg):
            left, prev = seg[p[1]], seg[p[1] - 1]
            if left.kind in ("op", "lp") or (left.kind == "word" and left.start == prev.end):
                p = None                    # `= 1/2 × V`, `= 1/4Z`: the readable part is not the whole right side
        pref.append(p)
        whole.append(bool(p) and p[1] == len(seg))
        cands, first_st = [], None
        for st in range(len(seg)):
            if st and seg[st - 1].kind == "punct" and seg[st - 1].text in "_^":
                continue                    # `Total_2 = ...`: a subscript is a label, not a quantity
            if st > 1 and seg[st - 1].text == "{" and seg[st - 2].text in "_^":
                continue
            if seg[st].kind in ("num", "lp") or (seg[st].kind == "op" and seg[st].op == "-"):
                r = _parse(seg, st)
                if r and r[1] == len(seg):
                    cands.append(r[0])
                    first_st = st if first_st is None else first_st
        if cands:
            # `25 classmates + his 1 teacher + 1 himself = 27`, `1 + 1 1/2 + 2 = 8`: the readable part is the
            # tail of a longer sum the parser could not follow, so its value says nothing about the result
            k = first_st - 1
            while k >= 0 and seg[k].kind == "word":
                k -= 1
            if k >= 0 and seg[k].kind in ("num", "rp"):
                k -= 1
                while k >= 0 and seg[k].kind == "word":
                    k -= 1
            if k >= 0 and seg[k].kind == "op":
                cands = []
            if first_st and seg[first_st - 1].kind == "num" and not seg[first_st - 1].unit:
                cands = []      # `1 1/2`, `350 000`: two numbers side by side, one quantity
        suff.append(cands)
    chains, closers, used, i = [], [], 0, 0
    while i < len(eqs):
        j = i
        while j + 1 < len(eqs) and whole[j + 1]:
            j += 1
        # eqs i..j join segs i..j+1; segs i+1..j are whole expressions
        tail = pref[j + 1][0] if pref[j + 1] else None
        mids = [pref[k][0] for k in range(i + 1, j + 1)]
        heads = suff[i]
        if tail is not None and (heads or mids or n_ops(tail)):
            approx = any(e.approx for e in eqs[i:j + 1])
            head, trimmed = None, False
            if heads:
                nxt = mids[0] if mids else tail
                with_op = [h for h in heads if n_ops(h)]
                head = heads[0]
                if with_op:
                    head = with_op[0]
                    for h in with_op:
                        if check(h, nxt, approx)[0] in ("exact", "rounded"):
                            trimmed = h is not with_op[0]
                            head = h
                            break
            exprs = ([head] if head is not None else []) + mids + [tail]
            if any(n_ops(e) for e in exprs):
                span = [t for e in exprs for n in walk(e) for t in n[1:] if isinstance(t, Tok)]
                a, b = min(t.start for t in span), max(t.end for t in span)
                chains.append({"exprs": exprs, "approx": approx, "text": s[a:b].strip(), "latex": latex,
                               "trimmed": trimmed, "line": line_no, "headed": head is not None,
                               "label": label(i) if head is None else "", "multiline": False})
                used += (j - i + 1) if len(exprs) > 1 else 0
        if tail is not None and bare(tail) and not mids and not any(n_ops(h) for h in heads):
            tok = bare(tail)[0]
            closers.append({"label": label(i), "node": tail, "text": s[eqs[i].start:tok.end].strip(), "approx": eqs[i].approx})
        i = j + 1
    return chains, closers, len(eqs), used


def audit(text: str) -> dict:
    """Every equation in one generation, checked as written and then with corrections carried forward.

    Returns {"equations": [...], "sub": {wrong: right}, "eq_signs": n, "eq_signs_used": n}.
    One equation per expression that has an operator; it is checked against what follows its `=`.
    """
    equations, sub, pending = [], {}, []
    n_eq = n_used = 0

    def process(ch):
        exprs = ch["exprs"]
        stated_node = exprs[-1] if bare(exprs[-1]) else (exprs[0] if bare(exprs[0]) else None)
        order = exprs if (stated_node is None or stated_node is not exprs[0]) else exprs[::-1]
        # `order` runs from the most original expression to the stated number (if there is one)
        slip_here = False
        for k in range(len(order) - 1):
            lhs, rhs = order[k], order[k + 1]
            if not n_ops(lhs):
                continue
            verdict, true, stated = check(lhs, rhs, ch["approx"])
            if verdict is None:
                continue
            slip_here |= verdict == "slip"
            equations.append({
                "line": ch["line"], "text": ch["text"], "verdict": verdict,
                "true": str(true), "stated": str(stated),
                "cats": categories(lhs, rhs, len(exprs), k == 0 and ch["headed"] and order is exprs, ch["latex"],
                                   ch["multiline"] and k == len(order) - 2),
                "trimmed": ch["trimmed"],
            })
        # carry: the value of the chain's first expression, with earlier corrections applied
        first = next((e for e in order if n_ops(e)), None)
        if stated_node is None or first is None:
            return
        raw_v, cor_v = values(first), values(first, sub)
        if not raw_v or not cor_v:
            return
        tok, sign = bare(stated_node)
        stated = sign * tok.val
        pick = min(range(len(raw_v)), key=lambda m: abs(raw_v[m] - stated)) if len(raw_v) == len(cor_v) else 0
        corrected = cor_v[pick]
        substituted = corrected != raw_v[pick]
        if (slip_here or substituted) and corrected != stated:
            sub[stated] = corrected

    for ln, raw in enumerate(text.split("\n")):
        chains, closers, a, b = extract_line(raw, ln)
        n_eq, n_used = n_eq + a, n_used + b
        for p in [p for p in pending if ln - p["line"] > 6]:      # no result ever stated
            pending.remove(p)
            process(p)
        for c in closers:
            for p in reversed(pending):
                gap = ln - p["line"]
                if (c["label"] and c["label"] == p["label"]) or (not c["label"] and gap <= 2):
                    p["exprs"].append(c["node"])
                    p["text"] += "  ⏎  " + c["text"]
                    p["approx"] |= c["approx"]
                    p["multiline"] = True
                    pending.remove(p)
                    process(p)
                    n_used += 2 if len(p["exprs"]) == 2 else 1
                    break
        for ch in chains:
            if bare(ch["exprs"][-1]) or bare(ch["exprs"][0]):
                process(ch)
            else:
                pending.append(ch)
    for p in pending:
        process(p)
    return {"equations": equations, "sub": sub, "eq_signs": n_eq, "eq_signs_used": n_used}


# ---------------------------------------------------------------- final answers

_FINAL = re.compile(r"(?i)final\s+answer\s*(?:is)?\s*[:=]?\s*(.*)")
_BOXED = re.compile(r"\\boxed\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}")
_ANSWER_IS = re.compile(r"(?i)\banswer\s+is\s*:?\s*(.*)")


def _number_in(s: str):
    s, _ = normalise(s)
    toks = [t for t in tokenize(s.split("=")[-1])]
    for i, t in enumerate(toks):
        if t.kind == "num":
            neg = i > 0 and toks[i - 1].kind == "op" and toks[i - 1].op == "-" and (i < 2 or toks[i - 2].kind != "num")
            return -t.val if neg else t.val
    return None


def final_answer(text: str):
    """(value or None, how it was found). The marker the prompt asks for first, then common fallbacks."""
    text = text.split("</think>")[-1]
    for how, rx in (("final_answer_line", _FINAL), ("boxed", _BOXED), ("answer_is", _ANSWER_IS)):
        ms = list(rx.finditer(text))
        for m in reversed(ms):
            body = m.group(1)
            if how == "final_answer_line" and not body.strip():   # number on the next line
                body = text[m.end():].strip().split("\n")[0]
            v = _number_in(body.split("\n")[0])
            if v is not None:
                return v, how
    last = None
    for line in text.split("\n"):
        for t in tokenize(normalise(line)[0]):
            if t.kind == "num":
                last = t.val
    return last, ("last_number" if last is not None else "none")


def parse_gold(g) -> Fraction:
    return Fraction(str(g).replace(",", "").replace("$", "").strip())


def same(a, b) -> bool:
    return a is not None and b is not None and abs(a - b) < Fraction(1, 10 ** 6)


# ---------------------------------------------------------------- scoring

def score(row: dict) -> dict:
    gold = parse_gold(row["gold"])
    a = audit(row["generation"])
    pred, how = final_answer(row["generation"])
    oracle = a["sub"].get(pred, pred) if pred is not None else None
    base_ok, oracle_ok = same(pred, gold), same(oracle, gold)
    eqs = a["equations"]
    slips = sum(e["verdict"] == "slip" for e in eqs)
    if base_ok:
        cls = "correct"
    elif oracle_ok:
        cls = "slip_rescued"
    elif slips:
        cls = "slip_not_rescued"
    elif eqs:
        cls = "wrong_setup"
    else:
        cls = "no_equations"
    return {"idx": row.get("idx"), "gold": str(gold), "pred": None if pred is None else str(pred),
            "oracle_pred": None if oracle is None else str(oracle), "answer_found_by": how,
            "base_correct": base_ok, "oracle_correct": oracle_ok, "class": cls,
            "n_equations": len(eqs), "n_slips": slips, "n_rounded": sum(e["verdict"] == "rounded" for e in eqs),
            "eq_signs": a["eq_signs"], "eq_signs_used": a["eq_signs_used"],
            "hit_max": bool(row.get("hit_max")), "equations": eqs}


def _pct(a, b):
    return round(100 * a / b, 2) if b else None


def summarise(scored: list[dict], boot: int = 5000) -> dict:
    n = len(scored)
    base = sum(s["base_correct"] for s in scored)
    orac = sum(s["oracle_correct"] for s in scored)
    cls = {}
    for s in scored:
        cls[s["class"]] = cls.get(s["class"], 0) + 1
    wrong = n - base
    slip_wrong = cls.get("slip_rescued", 0) + cls.get("slip_not_rescued", 0)
    rescued = sum((not s["base_correct"]) and s["oracle_correct"] for s in scored)
    broken = sum(s["base_correct"] and not s["oracle_correct"] for s in scored)
    rng = random.Random(0)
    diffs = [int(s["oracle_correct"]) - int(s["base_correct"]) for s in scored]
    gains = sorted(100 * sum(rng.choices(diffs, k=n)) / n for _ in range(boot)) if n else [0.0]
    eqs = [e for s in scored for e in s["equations"]]
    cats = {}
    for c in CATEGORIES:
        sel = [e for e in eqs if c in e["cats"]]
        cats[c] = {"n": len(sel), "pct_of_equations": _pct(len(sel), len(eqs)),
                   "slips": sum(e["verdict"] == "slip" for e in sel)}
    out_sah = [e for e in eqs if "sah_proxy" not in e["cats"]]
    cats["outside_sah_proxy"] = {"n": len(out_sah), "pct_of_equations": _pct(len(out_sah), len(eqs)),
                                 "slips": sum(e["verdict"] == "slip" for e in out_sah)}
    gain = 100 * (orac - base) / n if n else 0.0
    return {
        "n": n,
        "base_correct": base, "base_accuracy_pct": _pct(base, n),
        "oracle_correct": orac, "oracle_accuracy_pct": _pct(orac, n),
        "oracle_gain_points": round(gain, 2),
        "oracle_gain_ci95_points": [round(gains[int(0.025 * (len(gains) - 1))], 2), round(gains[int(0.975 * (len(gains) - 1))], 2)],
        "rescued": rescued, "broken": broken,
        "upper_bound_accuracy_pct": _pct(base + slip_wrong, n),
        "upper_bound_note": "base plus every wrong answer that contains at least one arithmetic slip",
        "wrong": wrong, "classes": cls,
        "wrong_split": {"arithmetic_slip": slip_wrong, "arithmetic_slip_pct_of_wrong": _pct(slip_wrong, wrong),
                        "wrong_setup": wrong - slip_wrong, "wrong_setup_pct_of_wrong": _pct(wrong - slip_wrong, wrong),
                        "of_wrong_setup_with_no_equation_to_audit": cls.get("no_equations", 0)},
        "equations": {"n": len(eqs), "per_problem": round(len(eqs) / n, 2) if n else None,
                      "exact": sum(e["verdict"] == "exact" for e in eqs),
                      "rounded": sum(e["verdict"] == "rounded" for e in eqs),
                      "slips": sum(e["verdict"] == "slip" for e in eqs),
                      "head_trimmed_to_fit": sum(e["trimmed"] for e in eqs),
                      "eq_signs": sum(s["eq_signs"] for s in scored),
                      "eq_signs_in_equations": sum(s["eq_signs_used"] for s in scored)},
        "categories": cats,
        "problems_with_no_equation": sum(s["n_equations"] == 0 for s in scored),
        "answer_found_by": {k: sum(s["answer_found_by"] == k for s in scored)
                            for k in ("final_answer_line", "boxed", "answer_is", "last_number", "none")},
        "hit_max_tokens": sum(s["hit_max"] for s in scored),
        "gate": {"threshold_points": GATE_POINTS, "passes": gain >= GATE_POINTS,
                 "prediction_logged_before_run": "oracle gain <= 3 points, 65%",
                 "prediction_held": gain <= GATE_POINTS},
    }


def report(sm: dict) -> str:
    L = [f"problems                 {sm['n']}",
         f"(a) base accuracy        {sm['base_accuracy_pct']}%  ({sm['base_correct']}/{sm['n']})",
         f"(b) oracle-router        {sm['oracle_accuracy_pct']}%  ({sm['oracle_correct']}/{sm['n']})",
         f"    gain                 {sm['oracle_gain_points']:+} points, 95% CI {sm['oracle_gain_ci95_points']} "
         f"(rescued {sm['rescued']}, broken {sm['broken']})",
         f"    upper bound          {sm['upper_bound_accuracy_pct']}%  ({sm['upper_bound_note']})",
         f"(c) wrong answers        {sm['wrong']}: arithmetic slip {sm['wrong_split']['arithmetic_slip']} "
         f"({sm['wrong_split']['arithmetic_slip_pct_of_wrong']}%), wrong setup {sm['wrong_split']['wrong_setup']} "
         f"({sm['wrong_split']['wrong_setup_pct_of_wrong']}%)",
         f"    classes              {sm['classes']}",
         f"equations                {sm['equations']['n']} ({sm['equations']['per_problem']} per problem): "
         f"exact {sm['equations']['exact']}, rounded {sm['equations']['rounded']}, slips {sm['equations']['slips']}; "
         f"{sm['equations']['eq_signs_in_equations']} of {sm['equations']['eq_signs']} '=' signs covered",
         "category                    equations   share   slips"]
    for c, v in sm["categories"].items():
        L.append(f"  {c:26s}{v['n']:9d}  {str(v['pct_of_equations']):>6}%  {v['slips']:6d}")
    L.append(f"answer found by          {sm['answer_found_by']}; hit max tokens {sm['hit_max_tokens']}")
    g = sm["gate"]
    L.append(f"GATE ({g['threshold_points']} points): {'PASS, go to step 1' if g['passes'] else 'STOP, write it up'}; "
             f"prediction '{g['prediction_logged_before_run']}' {'held' if g['prediction_held'] else 'failed'}")
    return "\n".join(L)


def load(paths: list[str]) -> list[dict]:
    rows, seen = [], set()
    for p in paths:
        with open(p, encoding="utf-8") as f:
            for line in f:
                if line.strip():
                    r = json.loads(line)
                    if r.get("idx") not in seen:
                        seen.add(r.get("idx"))
                        rows.append(r)
    return sorted(rows, key=lambda r: (r.get("idx") is None, r.get("idx")))


# ---------------------------------------------------------------- self-test

EXTRACTOR_CASES = [
    # (text, [(verdict, true value, categories that must be present)])
    ("3 dozen * $68 = $204", [("exact", "204", ["dollar_prefix", "units"])]),            # Sah's non-trigger
    ("5 * 250 = 1250", [("exact", "1250", ["sah_proxy"])]),
    ("So she pays $1,250.50 + $49.50 = $1,300 in total.", [("exact", "1300", ["dollar_prefix", "decimals", "thousands_comma"])]),
    ("60 miles / 1.5 hours = 40 mph", [("exact", "40", ["units", "decimals", "division"])]),
    ("204 + 160 + 330 = 794", [("slip", "694", ["chained_ops"])]),
    ("2 * 3 + 4 = 6 + 4 = 10", [("exact", "10", ["chained_ops", "chained_equality"]), ("exact", "10", ["chained_equality"])]),
    ("\\( \\frac{3}{4} \\times 60 = 45 \\)", [("exact", "45", ["division", "latex", "word_or_unicode_operator"])]),
    ("Total = 12 × 4 = 48 eggs", [("exact", "48", ["word_or_unicode_operator", "units"])]),
    ("20% of 150 = 30", [("exact", "30", ["percent"])]),
    ("10 / 3 ≈ 3.33", [("rounded", "10/3", ["division", "decimals"])]),
    ("80 - 220 = -140", [("exact", "-140", ["negative"])]),
    ("- **Step 2:** (15 + 25) x 3 = 120 pencils", [("exact", "120", ["parentheses", "word_or_unicode_operator", "units"])]),
    ("7 * 9 = 64", [("slip", "63", ["sah_proxy"])]),
    ("On day 2 - 5 * 3 = 15 pages", [("exact", "15", [])]),                               # head trimmed to fit
    ("The total is 15 apples.", []),
    ("x = 5", []),
    ("*   Calculation for total: $2 \\text{ (blue)} + 1 \\text{ (white)} = 3$ bolts.", [("exact", "3", ["units", "latex"])]),
    ("$$84 \\text{ eggs} \\div 12 \\text{ eggs/dozen} = 7 \\text{ dozens}$$", [("exact", "7", ["units", "division", "latex"])]),
    ("The tip is $\\$40 \\times 0.15 = \\$6$.", [("exact", "6", ["dollar_prefix", "decimals", "latex"])]),
    ("Remaining eggs = 16 - 7\nRemaining eggs = 9", [("exact", "9", ["multi_line"])]),
    ("$$g = 40 + 30$$\n$$g = 80$$", [("slip", "70", ["multi_line", "latex"])]),
    ("$$ \\text{Total} = 60 + 180 + 126 $$\n$$ = 366 $$", [("exact", "366", ["chained_ops", "multi_line"])]),
    ("$(13 - x) \\times 15 - 160 = 5$", []),
    ("$12 - 2 = 10$", [("exact", "10", ["latex", "sah_proxy_ignoring_math_delimiters"])]),
    ("45 + 5 = 2S", []),                                                                  # unknown on the right
    ("$32 = \\frac{1}{2} \\times V_{initial}$", []),                                       # subscripted unknown
    ("$$\\text{Total Time}_2 = 60 + 57$$", []),                                           # subscripted label
    ("48 ÷ 6 = 8 boxes, so 8 × $2.50 = $20", [("exact", "8", ["division"]), ("exact", "20", ["dollar_prefix", "decimals"])]),
]


def self_test() -> int:
    fails = []
    for text, want in EXTRACTOR_CASES:
        got = audit(text)["equations"]
        ok = len(got) == len(want)
        for g, (verdict, true, cats) in zip(got, want):
            ok &= g["verdict"] == verdict and Fraction(g["true"]) == Fraction(true) and all(c in g["cats"] for c in cats)
        if not ok:
            fails.append(f"extractor: {text!r}\n   want {want}\n   got  {[(g['verdict'], g['true'], g['cats']) for g in got]}")
    fx = json.loads((HERE / "fixture" / "fixture.json").read_text(encoding="utf-8"))
    rows = fx["problems"]
    scored = [score(r) for r in rows]
    for r, s in zip(rows, scored):
        for k, v in r["expect"].items():
            if s[k] != v:
                fails.append(f"fixture idx {r['idx']}: {k} = {s[k]!r}, expected {v!r}")
    sm = summarise(scored, boot=500)
    for k, v in fx["expect_summary"].items():
        got = sm
        for part in k.split("."):
            got = got[part]
        if got != v:
            fails.append(f"fixture summary: {k} = {got!r}, expected {v!r}")
    print(report(sm))
    print()
    if fails:
        print(f"SELF-TEST FAILED: {len(fails)} check(s)")
        for f in fails:
            print(" -", f)
        return 1
    n_checks = len(EXTRACTOR_CASES) + sum(len(r["expect"]) for r in rows) + len(fx["expect_summary"])
    print(f"SELF-TEST PASSED: {len(EXTRACTOR_CASES)} extractor cases, {len(rows)} fixture problems, {n_checks} checks")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("paths", nargs="*", help="generation JSONL files (default: generations/*.jsonl)")
    ap.add_argument("--out", type=Path, help="write the summary and per-problem scores here as JSON")
    ap.add_argument("--self-test", action="store_true", help="run the 10-problem fixture and the extractor cases")
    ap.add_argument("--references", action="store_true",
                    help="audit GSM8K's own reference solutions (the `reference` field) instead of the generations: "
                         "every slip found there is an extractor error or a dataset error")
    ap.add_argument("--show", type=int, default=0, metavar="N", help="print N sampled equations per verdict, to read")
    a = ap.parse_args(argv)
    if a.self_test:
        return self_test()
    paths = a.paths or sorted(glob.glob(str(HERE / "generations" / "*.jsonl")))
    if not paths:
        print("no generation files: pull the Kaggle job's output into generations/ first", file=sys.stderr)
        return 2
    rows = load(paths)
    if a.references:
        rows = [dict(r, generation=re.sub(r"<<[^>]*>>", "", r["reference"]).split("####")[0]
                     + "\nFinal answer: " + str(r["gold"]), hit_max=False) for r in rows]
    scored = [score(r) for r in rows]
    sm = summarise(scored)
    sm["models"] = sorted({r.get("model") for r in rows if r.get("model")})
    print(report(sm))
    if a.show:
        rng = random.Random(1)
        for verdict in ("slip", "rounded", "exact"):
            pool = [(s["idx"], e) for s in scored for e in s["equations"] if e["verdict"] == verdict]
            print(f"\n-- {verdict}: {len(pool)}")
            for idx, e in rng.sample(pool, min(a.show, len(pool))):
                print(f"  [{idx}] {e['text']!r}  true {e['true']}  {e['cats']}")
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps({"summary": sm, "problems": scored}, indent=1), encoding="utf-8")
        print(f"wrote {a.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
