import re

_ID = re.compile(r'[0-9A-Za-z-]+')


def _num(x):
    if not (x.isascii() and x.isdigit()):
        raise ValueError(x)
    if len(x) > 1 and x[0] == '0':
        raise ValueError(x)
    return int(x)


def _parse(v):
    if not isinstance(v, str):
        raise ValueError(v)
    main = v
    if '+' in main:
        main, build = main.split('+', 1)
        for i in build.split('.'):
            if not _ID.fullmatch(i):
                raise ValueError(v)
    pre = None
    if '-' in main:
        main, p = main.split('-', 1)
        pre = []
        for i in p.split('.'):
            if not _ID.fullmatch(i):
                raise ValueError(v)
            if i.isdigit():
                pre.append((0, _num(i), ''))
            else:
                pre.append((1, 0, i))
    parts = main.split('.')
    if len(parts) != 3:
        raise ValueError(v)
    return tuple(_num(p) for p in parts), pre


def semver_compare(a, b):
    na, pa = _parse(a)
    nb, pb = _parse(b)
    if na != nb:
        return -1 if na < nb else 1
    if pa is None and pb is None:
        return 0
    if pa is None:
        return 1
    if pb is None:
        return -1
    if pa == pb:
        return 0
    return -1 if pa < pb else 1
