def _upto(n):
    """Total set bits over 0..n-1."""
    total = 0
    for b in range(n.bit_length()):
        full, rem = divmod(n, 1 << (b + 1))
        total += full << b
        total += max(0, rem - (1 << b))
    return total


def count_set_bits(lo, hi):
    for v in (lo, hi):
        if isinstance(v, bool) or not isinstance(v, int) or v < 0:
            raise ValueError("bad bound")
    if lo > hi:
        return 0
    return _upto(hi + 1) - _upto(lo)
