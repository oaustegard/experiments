"""Plant contradictions: a sentence copied far from its original, with its number tripled (drift) or a party's
prohibition turned into a permission (flip). Gold = the inserted sentence."""
import re, random

SENT = re.compile(r"(?<![^\s])[A-Z(](?:[^.\n]|\.(?=\S|\s+[a-z])|\n(?!\s*\n)){40,400}\.(?!\S|\s+[a-z])")
NUM = re.compile(r"\b(\d{1,3})\)?\s*(?:\([\w-]+\)\s*)?(?:calendar |business )?(days?|months?|years?)\b", re.I)
NOT_PARTY = {"This", "Agreement", "Section", "Nothing", "It", "Article", "Provision", "Term", "Such", "That", "Notice"}
NEG = re.compile(r"\b([A-Z][A-Za-z]+|party|Party) (shall not|will not|may not)"
                 r"(?= (?!be\b|apply\b|result\b|constitute\b|affect\b|limit\b|operate\b)[a-z]+)")

ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
WORDNUM = re.compile(r"((?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|"
                     r"sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|"
                     r"hundred|and)[\s-]*)+)\(\s*$", re.I)

def words(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")
    return ONES[n // 100] + " hundred" + (" and " + words(n % 100) if n % 100 else "")

def _triple(s):
    """Triple the first period's number, and its spelled-out twin ("thirty (30) days" -> "ninety (90) days")."""
    n = NUM.search(s); v = int(n.group(1)) * 3
    head, tail = s[:n.start(1)], s[n.end(1):]
    w = WORDNUM.search(head)
    if w:
        head = head[:w.start(1)] + words(v) + " ("
    return head + str(v) + tail

def _insert(text, at_frac, sent):
    i = text.find("\n\n", int(len(text) * at_frac))
    i = i if i > 0 else len(text)
    return text[:i] + "\n\n" + sent + "\n" + text[i:]

def _far(text, pos):
    return 0.85 if pos / len(text) < 0.5 else 0.15

def _starts_sentence(text, i):
    """The match begins a sentence: text start, a blank line, or after . : ; )"""
    j = i - 1
    while j >= 0 and text[j] in " \t\n":
        j -= 1
    return j < 0 or text[j] in ".:;)" or "\n\n" in text[j:i]

def _flip(s):
    m = next((m for m in NEG.finditer(s) if m.group(1) not in NOT_PARTY), None)
    return s[:m.start(2)] + "may" + s[m.end(2):] if m else None

def mutants(text, seed=0, per_kind=2):
    rng = random.Random(seed)
    out = []
    drift = [m for m in SENT.finditer(text) if NUM.search(m.group()) and _starts_sentence(text, m.start())]
    for m in rng.sample(drift, min(per_kind, len(drift))):
        s = " ".join(m.group().split()); new = _triple(s)
        out.append({"kind": "drift", "text": _insert(text, _far(text, m.start()), new), "planted": new, "original": s})
    flip = [m for m in SENT.finditer(text) if _flip(m.group()) and _starts_sentence(text, m.start())]
    for m in rng.sample(flip, min(per_kind, len(flip))):
        s = " ".join(m.group().split()); new = _flip(s)
        out.append({"kind": "flip", "text": _insert(text, _far(text, m.start()), new), "planted": new, "original": s})
    return out
