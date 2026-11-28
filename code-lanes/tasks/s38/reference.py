import re

_PAT = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})", re.ASCII)


def _leap(y):
    return y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)


def _ordinal(s):
    m = _PAT.fullmatch(s) if isinstance(s, str) else None
    if not m:
        raise ValueError("bad date format")
    y, mo, d = (int(g) for g in m.groups())
    if y < 1 or not 1 <= mo <= 12:
        raise ValueError("bad date")
    dim = [31, 29 if _leap(y) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]
    if not 1 <= d <= dim:
        raise ValueError("bad day")
    p = y - 1
    n = p * 365 + p // 4 - p // 100 + p // 400
    n += sum([31, 29 if _leap(y) else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][: mo - 1])
    return n + d


def days_between(start, end):
    a = _ordinal(start)
    b = _ordinal(end)
    return b - a
