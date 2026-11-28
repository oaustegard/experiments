def parse_ini(text):
    root = {}
    cur = root
    for raw in text.split('\n'):
        line = raw.strip()
        if not line or line[0] in ';#':
            continue
        if line[0] == '[':
            if not line.endswith(']'):
                raise ValueError(line)
            name = line[1:-1].strip()
            parts = [p.strip() for p in name.split('.')]
            if not name or any(not p for p in parts):
                raise ValueError(line)
            cur = root
            for p in parts:
                if p not in cur:
                    cur[p] = {}
                nxt = cur[p]
                if not isinstance(nxt, dict):
                    raise ValueError(line)
                cur = nxt
            continue
        if '=' not in line:
            raise ValueError(line)
        k, v = line.split('=', 1)
        k = k.strip()
        v = v.strip()
        if not k:
            raise ValueError(line)
        if len(v) >= 2 and v[0] == '"' and v[-1] == '"':
            v = v[1:-1]
        if isinstance(cur.get(k), dict):
            raise ValueError(line)
        cur[k] = v
    return root
