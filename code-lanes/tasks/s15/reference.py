def diff_size(a, b):
    x = [l.rstrip() for l in a]
    y = [l.rstrip() for l in b]
    x = [l for l in x if l]
    y = [l for l in y if l]
    prev = [0] * (len(y) + 1)
    for i in range(1, len(x) + 1):
        cur = [0] * (len(y) + 1)
        for j in range(1, len(y) + 1):
            if x[i - 1] == y[j - 1]:
                cur[j] = prev[j - 1] + 1
            else:
                cur[j] = max(prev[j], cur[j - 1])
        prev = cur
    return len(x) + len(y) - 2 * prev[len(y)]
