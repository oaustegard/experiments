_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
         'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen',
         'eighteen', 'nineteen']
_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']


def _below_1000(n):
    parts = []
    h, r = divmod(n, 100)
    if h:
        parts.append(_ONES[h] + ' hundred')
    if r:
        if r < 20:
            parts.append(_ONES[r])
        else:
            t, o = divmod(r, 10)
            parts.append(_TENS[t] + ('-' + _ONES[o] if o else ''))
    return ' '.join(parts)


def number_to_words(n):
    if not isinstance(n, int) or isinstance(n, bool) or abs(n) > 999_999_999:
        raise ValueError(n)
    if n == 0:
        return 'zero'
    sign = 'minus ' if n < 0 else ''
    n = abs(n)
    m, rest = divmod(n, 1_000_000)
    th, u = divmod(rest, 1000)
    parts = []
    if m:
        parts.append(_below_1000(m) + ' million')
    if th:
        parts.append(_below_1000(th) + ' thousand')
    if u:
        parts.append(_below_1000(u))
    return sign + ' '.join(parts)
