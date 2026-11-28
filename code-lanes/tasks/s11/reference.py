import re

_TOK = re.compile(r'\s*(?:(\d+(?:\.\d+)?)|(.))')


def evaluate(expr):
    if not isinstance(expr, str):
        raise ValueError(expr)
    toks = []
    pos = 0
    while pos < len(expr):
        if expr[pos:].strip() == '':
            break
        m = _TOK.match(expr, pos)
        if m.group(1) is not None:
            toks.append(('n', m.group(1)))
        elif m.group(2) in '+-*/()':
            toks.append(('o', m.group(2)))
        else:
            raise ValueError(m.group(2))
        pos = m.end()
    if not toks:
        raise ValueError('empty')
    i = 0

    def peek():
        return toks[i] if i < len(toks) else (None, None)

    def parse_expr():
        nonlocal i
        v = parse_term()
        while peek() in (('o', '+'), ('o', '-')):
            op = toks[i][1]
            i += 1
            r = parse_term()
            v = v + r if op == '+' else v - r
        return v

    def parse_term():
        nonlocal i
        v = parse_unary()
        while peek() in (('o', '*'), ('o', '/')):
            op = toks[i][1]
            i += 1
            r = parse_unary()
            if op == '*':
                v = v * r
            else:
                if r == 0:
                    raise ZeroDivisionError
                v = v / r
        return v

    def parse_unary():
        nonlocal i
        t = peek()
        if t in (('o', '-'), ('o', '+')):
            i += 1
            v = parse_unary()
            return -v if t[1] == '-' else v
        return parse_atom()

    def parse_atom():
        nonlocal i
        t = peek()
        if t[0] == 'n':
            i += 1
            return float(t[1])
        if t == ('o', '('):
            i += 1
            v = parse_expr()
            if peek() != ('o', ')'):
                raise ValueError('expected )')
            i += 1
            return v
        raise ValueError('unexpected')

    v = parse_expr()
    if i != len(toks):
        raise ValueError('trailing')
    return float(v)
