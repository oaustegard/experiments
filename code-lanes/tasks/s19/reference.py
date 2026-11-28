def normalize_path(path):
    absolute = path.startswith('/')
    out = []
    for seg in path.split('/'):
        if seg == '' or seg == '.':
            continue
        if seg == '..':
            if out and out[-1] != '..':
                out.pop()
            elif not absolute:
                out.append('..')
        else:
            out.append(seg)
    if absolute:
        return '/' + '/'.join(out)
    return '/'.join(out) or '.'
