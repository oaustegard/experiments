import re

_D = re.compile(r'[0-9]+')


def expand_cron_field(field, lo, hi):
    if not isinstance(field, str) or field == '':
        raise ValueError(field)
    out = set()
    for item in field.split(','):
        if item == '':
            raise ValueError(field)
        parts = item.split('/')
        if len(parts) > 2:
            raise ValueError(item)
        rng = parts[0]
        has_step = len(parts) == 2
        step = 1
        if has_step:
            if not _D.fullmatch(parts[1]):
                raise ValueError(item)
            step = int(parts[1])
            if step < 1:
                raise ValueError(item)
        if rng == '*':
            a, b = lo, hi
        elif _D.fullmatch(rng):
            a = int(rng)
            b = hi if has_step else a
        else:
            ends = rng.split('-')
            if len(ends) != 2 or not _D.fullmatch(ends[0]) or not _D.fullmatch(ends[1]):
                raise ValueError(item)
            a, b = int(ends[0]), int(ends[1])
        if a < lo or b > hi or a > b:
            raise ValueError(item)
        out.update(range(a, b + 1, step))
    return sorted(out)
