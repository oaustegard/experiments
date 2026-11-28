import re
from math import gcd

_PAT = re.compile(r"([+-]?)([0-9]+)(?:/([0-9]+))?", re.ASCII)


def _parse(s):
    m = _PAT.fullmatch(s) if isinstance(s, str) else None
    if not m:
        raise ValueError("bad fraction")
    sign, n, d = m.groups()
    n = int(n)
    d = 1 if d is None else int(d)
    if d == 0:
        raise ValueError("zero denominator")
    return (-n if sign == "-" else n), d


def frac_calc(a, op, b):
    if op not in ("+", "-", "*", "/"):
        raise ValueError("bad op")
    an, ad = _parse(a)
    bn, bd = _parse(b)
    if op == "+":
        n, d = an * bd + bn * ad, ad * bd
    elif op == "-":
        n, d = an * bd - bn * ad, ad * bd
    elif op == "*":
        n, d = an * bn, ad * bd
    else:
        if bn == 0:
            raise ZeroDivisionError("division by zero")
        n, d = an * bd, ad * bn
    if d < 0:
        n, d = -n, -d
    g = gcd(abs(n), d)
    n //= g
    d //= g
    return str(n) if d == 1 else f"{n}/{d}"
