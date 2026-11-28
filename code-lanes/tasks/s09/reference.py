def _words(s):
    words = []
    cur = ''
    n = len(s)
    for i, c in enumerate(s):
        if not (c.isascii() and c.isalnum()):
            if cur:
                words.append(cur)
                cur = ''
            continue
        if cur and 'A' <= c <= 'Z':
            prev = s[i - 1]
            nxt = s[i + 1] if i + 1 < n else ''
            if ('a' <= prev <= 'z') or ('0' <= prev <= '9') or \
                    (('A' <= prev <= 'Z') and 'a' <= nxt <= 'z'):
                words.append(cur)
                cur = ''
        cur += c
    if cur:
        words.append(cur)
    return [w.lower() for w in words]


def convert_case(s, style):
    if style not in ('snake', 'kebab', 'camel', 'pascal'):
        raise ValueError(style)
    w = _words(s)
    if style == 'snake':
        return '_'.join(w)
    if style == 'kebab':
        return '-'.join(w)
    if style == 'pascal':
        return ''.join(x.capitalize() for x in w)
    if not w:
        return ''
    return w[0] + ''.join(x.capitalize() for x in w[1:])
