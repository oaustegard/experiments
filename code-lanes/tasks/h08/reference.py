def whole_quotients(values, divisor):
    out = []
    for v in values:
        q = abs(v) // divisor
        out.append(-q if v < 0 else q)
    return out
