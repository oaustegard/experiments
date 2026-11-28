_DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


def _ok_base(b):
    return isinstance(b, int) and not isinstance(b, bool) and 2 <= b <= 36


def convert_base(s, from_base, to_base):
    if not _ok_base(from_base) or not _ok_base(to_base):
        raise ValueError("bad base")
    if not isinstance(s, str):
        raise ValueError("bad input")
    neg = s.startswith("-")
    body = s[1:] if neg else s
    if not body:
        raise ValueError("no digits")
    v = 0
    for ch in body:
        d = _DIGITS.find(ch.lower()) if ch.isascii() else -1
        if d < 0 or d >= from_base:
            raise ValueError("bad digit")
        v = v * from_base + d
    if v == 0:
        return "0"
    out = []
    n = v
    while n:
        n, r = divmod(n, to_base)
        out.append(_DIGITS[r])
    return ("-" if neg else "") + "".join(reversed(out))
