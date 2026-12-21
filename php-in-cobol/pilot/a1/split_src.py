"""One-off helper: split src/main.cob into main.cob + one source file per nested
program, giving the shared state EXTERNAL storage (nested LOCAL-STORAGE is not
allowed by GnuCOBOL 3.1). Run once: python3 -I split_src.py"""
import re

P = '/home/user/experiments/php-in-cobol/pilot/a1/src/'
lines = open(P + 'main.cob').read().split('\n')


def idx(prefix):
    for i, l in enumerate(lines):
        if l.startswith(prefix):
            return i
    raise SystemExit('missing ' + prefix)


h1 = idx('*> ---- global')
h2 = idx('PROCEDURE DIVISION.')
st = idx('*> ---------------- statements')

ext = []
for l in lines[h1:h2]:
    if l.startswith('*>') or not l.strip():
        continue
    if 'GLOBAL' in l:
        l = l.replace(' GLOBAL', ' EXTERNAL')
        if not l.lstrip().startswith('88'):
            l = re.sub(r'\s+VALUE\s+(?:"[^"]*"|[^\s.]+)', '', l)
    ext.append(l)
ext_text = '\n'.join(ext)

main = ('\n'.join(lines[:h1]) + '\n' + ext_text + '\n'
        + '\n'.join(lines[h2:st]) + '\nEND PROGRAM phpcob.\n')
main = main.replace('MAIN-PARA.\n',
                    'MAIN-PARA.\n    MOVE 1 TO tk-pos\n    MOVE "1" TO ws-exec\n'
                    '    MOVE 0 TO ws-ctl\n    MOVE 0 TO cur-frame\n'
                    '    MOVE 0 TO next-frame\n    MOVE 0 TO ar-sp\n'
                    '    MOVE 0 TO vr-count\n    MOVE 0 TO fn-count\n', 1)
open(P + 'main.cob', 'w').write(main)


def block(name):
    s = None
    for i, l in enumerate(lines):
        if l.startswith('PROGRAM-ID. ' + name + ' ') or l.startswith('PROGRAM-ID. ' + name + '.'):
            s = i - 1
        if s is not None and l.startswith('END PROGRAM ' + name + '.'):
            return lines[s:i + 1]
    raise SystemExit('no block ' + name)


for name in ['phpst', 'phpex', 'phpvar', 'phpstr', 'phpnum', 'phptru']:
    b = '\n'.join(block(name))
    if 'LOCAL-STORAGE SECTION.' in b:
        b = b.replace('LOCAL-STORAGE SECTION.',
                      'WORKING-STORAGE SECTION.\n' + ext_text + '\nLOCAL-STORAGE SECTION.', 1)
    elif 'WORKING-STORAGE SECTION.' in b:
        b = b.replace('WORKING-STORAGE SECTION.', 'WORKING-STORAGE SECTION.\n' + ext_text, 1)
    else:
        b = b.replace('LINKAGE SECTION.',
                      'WORKING-STORAGE SECTION.\n' + ext_text + '\nLINKAGE SECTION.', 1)
    open(P + name + '.cob', 'w').write(b + '\n')
print('split ok')
