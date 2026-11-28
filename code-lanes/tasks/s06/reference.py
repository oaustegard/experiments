from urllib.parse import unquote_to_bytes


def _dec(x):
    return unquote_to_bytes(x.replace('+', ' ')).decode('utf-8', errors='replace')


def parse_query(qs):
    if qs.startswith('?'):
        qs = qs[1:]
    out = {}
    for pair in qs.split('&'):
        if pair == '':
            continue
        k, _, v = pair.partition('=')
        out.setdefault(_dec(k), []).append(_dec(v))
    return out
