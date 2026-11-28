import re


def round_half_even(s, n):
    if isinstance(n, bool) or not isinstance(n, int) or n < 0:
        raise ValueError("bad n")
    if not isinstance(s, str) or not re.fullmatch(r"[+-]?[0-9]+(\.[0-9]+)?", s, re.ASCII):
        raise ValueError("bad number")
    neg = s.startswith("-")
    body = s.lstrip("+-")
    ip, _, fp = body.partition(".")
    digits = int(ip + fp)
    scale = len(fp)
    if scale <= n:
        q = digits * 10 ** (n - scale)
    else:
        div = 10 ** (scale - n)
        q, r = divmod(digits, div)
        twice = 2 * r
        if twice > div or (twice == div and q % 2 == 1):
            q += 1
    text = str(q).rjust(n + 1, "0")
    if n:
        text = text[:-n] + "." + text[-n:]
    if neg and q != 0:
        text = "-" + text
    return text
