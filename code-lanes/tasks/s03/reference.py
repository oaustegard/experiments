def _tokens(p):
    t = []
    i = 0
    n = len(p)
    while i < n:
        c = p[i]
        if c == '*':
            if not t or t[-1] != ('*',):
                t.append(('*',))
            i += 1
        elif c == '?':
            t.append(('?',))
            i += 1
        elif c == '\\':
            if i + 1 < n:
                t.append(('c', p[i + 1]))
                i += 2
            else:
                t.append(('c', '\\'))
                i += 1
        elif c == '[':
            j = i + 1
            neg = False
            if j < n and p[j] == '!':
                neg = True
                j += 1
            k = j + 1
            while k < n and p[k] != ']':
                k += 1
            if j >= n or k >= n:
                t.append(('c', '['))
                i += 1
            else:
                body = p[j:k]
                items = []
                m = 0
                while m < len(body):
                    if m + 2 < len(body) and body[m + 1] == '-':
                        items.append((body[m], body[m + 2]))
                        m += 3
                    else:
                        items.append((body[m], body[m]))
                        m += 1
                t.append(('[', neg, items))
                i = k + 1
        else:
            t.append(('c', c))
            i += 1
    return t


def glob_match(pattern, text):
    toks = _tokens(pattern)
    n = len(text)
    pos = {0}
    for tok in toks:
        new = set()
        for p in pos:
            if tok[0] == '*':
                new.update(range(p, n + 1))
            elif p < n:
                ch = text[p]
                if tok[0] == '?':
                    new.add(p + 1)
                elif tok[0] == 'c':
                    if ch == tok[1]:
                        new.add(p + 1)
                else:
                    ok = any(a <= ch <= b for a, b in tok[2])
                    if ok != tok[1]:
                        new.add(p + 1)
        pos = new
        if not pos:
            return False
    return n in pos
