import re

_PAT = re.compile(r"[+-]?[0-9]+(?:_[0-9]+)*", re.ASCII)


def parse_clamped(s, lo, hi):
    if lo > hi:
        raise ValueError("lo > hi")
    if not isinstance(s, str) or not _PAT.fullmatch(s):
        return None
    v = int(s.replace("_", ""))
    return max(lo, min(hi, v))
