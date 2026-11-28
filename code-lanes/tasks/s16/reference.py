def reindent(text, n):
    if not isinstance(n, int) or isinstance(n, bool) or n < 0:
        raise ValueError(n)
    info = []
    for ln in text.split('\n'):
        k = 0
        while k < len(ln) and ln[k] in ' \t':
            k += 1
        info.append((ln[:k].replace('\t', '    '), ln[k:]))
    widths = [len(lead) for lead, body in info if body]
    m = min(widths) if widths else 0
    out = []
    for lead, body in info:
        out.append(' ' * n + lead[m:] + body if body else '')
    return '\n'.join(out)
