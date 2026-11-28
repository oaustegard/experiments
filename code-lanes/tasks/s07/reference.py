def wrap_text(text, width):
    if not isinstance(width, int) or isinstance(width, bool) or width < 1:
        raise ValueError(width)
    lines = []
    cur = ''
    for w in text.split():
        if len(w) > width:
            if cur:
                lines.append(cur)
                cur = ''
            while len(w) > width:
                lines.append(w[:width])
                w = w[width:]
            cur = w
        elif not cur:
            cur = w
        elif len(cur) + 1 + len(w) <= width:
            cur += ' ' + w
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines
