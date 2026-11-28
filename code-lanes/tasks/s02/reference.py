import re

_R = re.compile(r'P(?:(\d+)W|(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?)')


def iso_duration_seconds(s):
    m = _R.fullmatch(s) if isinstance(s, str) else None
    if not m:
        raise ValueError(s)
    w, d, h, mi, sec = m.groups()
    if all(x is None for x in m.groups()):
        raise ValueError(s)
    if 'T' in s and h is None and mi is None and sec is None:
        raise ValueError(s)
    total = 0
    if w is not None:
        total += int(w) * 604800
    if d is not None:
        total += int(d) * 86400
    if h is not None:
        total += int(h) * 3600
    if mi is not None:
        total += int(mi) * 60
    if sec is not None:
        total += float(sec) if '.' in sec else int(sec)
    return total
