def rle_encode(s):
    out = []
    i = 0
    n = len(s)
    while i < n:
        j = i
        while j < n and s[j] == s[i]:
            j += 1
        c = s[i]
        out.append(str(j - i))
        if c in '0123456789\\':
            out.append('\\')
        out.append(c)
        i = j
    return ''.join(out)


def rle_decode(s):
    out = []
    i = 0
    n = len(s)
    while i < n:
        j = i
        while j < n and s[j] in '0123456789':
            j += 1
        digits = s[i:j]
        if not digits or digits[0] == '0':
            raise ValueError("bad count")
        if j >= n:
            raise ValueError("missing char")
        c = s[j]
        if c == '\\':
            if j + 1 >= n:
                raise ValueError("dangling backslash")
            c = s[j + 1]
            j += 1
        out.append(c * int(digits))
        i = j + 1
    return ''.join(out)
