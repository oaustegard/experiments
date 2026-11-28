import re

_PAIRS = [(1000, 'M'), (900, 'CM'), (500, 'D'), (400, 'CD'), (100, 'C'), (90, 'XC'),
          (50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')]
_CANON = re.compile(r'M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})')


def to_roman(n):
    if not isinstance(n, int) or isinstance(n, bool) or not 1 <= n <= 3999:
        raise ValueError(n)
    out = []
    for v, s in _PAIRS:
        while n >= v:
            out.append(s)
            n -= v
    return ''.join(out)


def from_roman(s):
    if not isinstance(s, str) or not s or not _CANON.fullmatch(s):
        raise ValueError(s)
    total = 0
    i = 0
    while i < len(s):
        for v, p in _PAIRS:
            if s.startswith(p, i):
                total += v
                i += len(p)
                break
    return total
