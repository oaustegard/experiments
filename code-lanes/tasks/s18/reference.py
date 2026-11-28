_TWO = ('==', '!=', '<=', '>=', '&&', '||')
_ONE = '+-*/<>=!(),;'


def tokenize(src):
    out = []
    i = 0
    n = len(src)
    while i < n:
        c = src[i]
        if c in ' \t\r\n\f\v':
            i += 1
        elif c == '#':
            while i < n and src[i] != '\n':
                i += 1
        elif '0' <= c <= '9':
            j = i
            while j < n and '0' <= src[j] <= '9':
                j += 1
            if j + 1 < n and src[j] == '.' and '0' <= src[j + 1] <= '9':
                j += 1
                while j < n and '0' <= src[j] <= '9':
                    j += 1
            out.append(('NUM', src[i:j]))
            i = j
        elif c == '_' or ('a' <= c <= 'z') or ('A' <= c <= 'Z'):
            j = i + 1
            while j < n and (src[j] == '_' or ('a' <= src[j] <= 'z') or ('A' <= src[j] <= 'Z')
                             or ('0' <= src[j] <= '9')):
                j += 1
            out.append(('IDENT', src[i:j]))
            i = j
        elif c == '"':
            j = i + 1
            buf = []
            while True:
                if j >= n:
                    raise ValueError('unterminated string')
                d = src[j]
                if d == '"':
                    break
                if d == '\\':
                    if j + 1 >= n or src[j + 1] not in '"\\':
                        raise ValueError('bad escape')
                    buf.append(src[j + 1])
                    j += 2
                else:
                    buf.append(d)
                    j += 1
            out.append(('STR', ''.join(buf)))
            i = j + 1
        elif src[i:i + 2] in _TWO:
            out.append(('OP', src[i:i + 2]))
            i += 2
        elif c in _ONE:
            out.append(('OP', c))
            i += 1
        else:
            raise ValueError('bad char %r' % c)
    return out
