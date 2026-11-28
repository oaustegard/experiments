def split_table_row(line):
    s = line.strip()
    if not s:
        return []
    seps = []
    i = 0
    n = len(s)
    while i < n:
        if s[i] == '\\' and i + 1 < n and s[i + 1] == '|':
            i += 2
            continue
        if s[i] == '|':
            seps.append(i)
        i += 1
    start = 0
    end = n
    if s[0] == '|':
        start = 1
    if end > start and (end - 1) in seps:
        end -= 1
    cells = []
    cur = start
    for p in seps:
        if p < start or p >= end:
            continue
        cells.append(s[cur:p])
        cur = p + 1
    cells.append(s[cur:end])
    return [c.replace('\\|', '|').strip() for c in cells]
