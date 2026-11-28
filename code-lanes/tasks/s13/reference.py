import re
from fractions import Fraction

_UNITS = ['B', 'KB', 'MB', 'GB', 'TB']
_RE = re.compile(r'\s*(\d+(?:\.\d+)?)\s*([A-Za-z]*)\s*')


def format_size(n):
    if not isinstance(n, int) or isinstance(n, bool) or n < 0:
        raise ValueError(n)
    if n < 1024:
        return '%d B' % n
    idx = 1
    while True:
        unit = 1024 ** idx
        tenths = (n * 20 + unit) // (2 * unit)
        if tenths >= 10240 and idx < 4:
            idx += 1
            continue
        break
    whole, frac = divmod(tenths, 10)
    num = str(whole) if frac == 0 else '%d.%d' % (whole, frac)
    return '%s %s' % (num, _UNITS[idx])


def parse_size(s):
    if not isinstance(s, str):
        raise ValueError(s)
    m = _RE.fullmatch(s)
    if not m:
        raise ValueError(s)
    unit = m.group(2).upper() or 'B'
    if unit not in _UNITS:
        raise ValueError(s)
    return int(Fraction(m.group(1)) * 1024 ** _UNITS.index(unit))
