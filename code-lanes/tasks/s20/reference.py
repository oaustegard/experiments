import re

_NAME = re.compile(r'[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*')


def render_template(template, variables):
    out = []
    i = 0
    n = len(template)
    while i < n:
        c = template[i]
        if c == '\\':
            if template.startswith('{{', i + 1):
                out.append('{{')
                i += 3
            else:
                out.append('\\')
                i += 1
            continue
        if template.startswith('{{', i):
            j = template.find('}}', i + 2)
            if j < 0:
                raise ValueError('unclosed tag')
            name = template[i + 2:j].strip()
            if not _NAME.fullmatch(name):
                raise ValueError('bad name %r' % name)
            cur = variables
            for part in name.split('.'):
                if isinstance(cur, dict) and part in cur:
                    cur = cur[part]
                else:
                    raise KeyError(name)
            out.append(str(cur))
            i = j + 2
            continue
        out.append(c)
        i += 1
    return ''.join(out)
