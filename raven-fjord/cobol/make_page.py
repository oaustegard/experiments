"""Puts the COBOL, the C and the WebAssembly into one HTML file. build.sh runs it.

  python3 make_page.py FOLDER BUILD    FOLDER holds RAVEN and DARKROOM as .c, .js, .wasm (with function names) and .wat
"""
import base64, json, pathlib, re, sys

HERE, OUT, BUILD = pathlib.Path(__file__).parent, pathlib.Path(sys.argv[1]), sys.argv[2]
FOLLOW = {
    'BODY-DISTANCE': "The raven's body is eight balls joined by cones. This works out how far a point is from its skin. The program calls it millions of times to find where feathers grow.",
    'MAKE-FEATHER': 'Makes one feather: a narrow, slightly curled sheet of triangles along a curve. The bird has 1,616 of them on its body alone, plus those on its wings, tail and legs.',
    'NOISE': 'Smooth random numbers in three dimensions. The mountains, the clouds, the mist and the patches of lichen are all built from this.',
    'CLOUD-COVER': 'How much cloud there is in one direction of the sky.',
}


def leb(b, i):
    v = s = 0
    while True:
        v |= (b[i] & 127) << s
        i, s = i + 1, s + 7
        if b[i - 1] < 128:
            return v, i


def sections(b):
    i = 8
    while i < len(b):
        size, at = leb(b, i + 1)
        yield b[i], i, at, at + size
        i = at + size


def without_names(b):
    """Drops the function names, which come last, so that everything else stays where it was."""
    return b[:8] + b''.join(b[start:end] for kind, start, _, end in sections(b) if kind != 0)


def bodies(b):
    """Offset and size of each function in the file, by name."""
    imported, code, names = 0, [], {}
    for kind, _, i, end in sections(b):
        if kind == 2:
            n, i = leb(b, i)
            for _ in range(n):
                for _ in range(2):
                    k, i = leb(b, i)
                    i += k
                assert b[i] == 0, 'only functions are imported'
                imported += 1
                _, i = leb(b, i + 1)
        elif kind == 10:
            n, i = leb(b, i)
            for _ in range(n):
                size, i = leb(b, i)
                code.append((i, size))
                i += size
        elif kind == 0:
            k, i = leb(b, i)
            if b[i:i + k] != b'name':
                continue
            i += k
            while i < end:
                part = b[i]
                size, i = leb(b, i + 1)
                stop = i + size
                if part == 1:
                    n, i = leb(b, i)
                    for _ in range(n):
                        f, i = leb(b, i)
                        k, i = leb(b, i)
                        names[b[i:i + k].decode()] = f
                        i += k
                i = stop
    return {name: code[f - imported] for name, f in names.items() if f >= imported}


files = {}
for p in ('RAVEN', 'DARKROOM'):
    files[p + '_COB'] = (HERE / f'{p}.cob').read_text()
    files[p + '_C'] = (OUT / f'{p}.c').read_text()
    files[p + '_JS'] = (OUT / f'{p}.js').read_text()
    named = (OUT / f'{p}.wasm').read_bytes()
    bare = without_names(named)
    text = base64.b64encode(bare).decode()
    files[p + '_WASM'] = '\n'.join(text[i:i + 160] for i in range(0, len(text), 160)) + '\n'
    if p == 'RAVEN':
        raven, raven_bare = bodies(named), bare
        assert named.startswith(bare[:bodies(named)['RAVEN'][0]])

cob, c, wat = files['RAVEN_COB'].split('\n'), files['RAVEN_C'], (OUT / 'RAVEN.wat').read_text()
excerpts = []
for name, what in FOLLOW.items():
    start = cob.index(f'       {name}.')
    end = next(i for i in range(start + 1, len(cob)) if re.match(r' {7}[A-Z]', cob[i]))
    while cob[end - 1].strip() == '' or cob[end - 1][6:7] == '*':
        end -= 1
    while cob[start - 1][6:7] == '*' and '****' not in cob[start - 1]:
        start -= 1
    function = next(m for m in re.finditer(r'^static void\n(paragraph_\d+) \(void\)\n\{.*?^\}', c, re.S | re.M) if re.search(rf'Paragraph {name} ', m[0]))
    text = re.search(rf'^ \(func \${function[1]}( .*)?\n.*?^ \)', wat, re.S | re.M)[0]
    offset, size = raven[function[1]]
    excerpts.append(dict(name=name, what=what, line=start + 1, cob='\n'.join(cob[start:end]), c=function[0],
                         wat='\n'.join(row[1:] for row in text.split('\n')), offset=offset, size=size))
assert 'b_436 + 16' in excerpts[0]['c'], 'page.template names this address as the place of EX'
files['EXCERPTS'] = json.dumps(excerpts, ensure_ascii=False).replace('<', '\\u003c') + '\n'
for name, text in files.items():
    assert '</script' not in text.lower() and '<!--' not in text, name

page = (HERE / 'page.template').read_text()
for name in ('worker', 'run'):
    page = page.replace('{{' + name.upper() + '_JS}}', (HERE / f'{name}.js').read_text())
CSP = ('''<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'none'; connect-src 'none'; '''
       '''style-src 'unsafe-inline'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:">''')
RELAY = f'<script src="../../../gpu-bridge/web/relay.js"></script><script>Relay.start({{ page: "raven-cobol", build: "{BUILD}" }})</script>'


def fill(csp):
    text = page.replace('{{CSP}}', csp).replace('{{BUILD}}', BUILD).replace('{{RAVEN_LINES}}', f'{len(cob) - 1:,}')
    size = sum(len(v.encode()) for v in files.values()) + len(text.encode())
    text = text.replace('{{PAGE_SIZE}}', f'{size / 1e6:.1f} MB')
    for name, value in files.items():
        text = text.replace('{{' + name + '}}', value)
    assert '{{' + 'RAVEN' not in text
    return text


web = HERE / 'web'
web.mkdir(exist_ok=True)
(web / 'index.html').write_text(fill(CSP))
# The same page with a log of what happened on the device. It talks to the network, so it is a separate file.
log = fill(RELAY)
for a, b in [('<meta charset="utf-8">', '<meta charset="utf-8"><meta name="robots" content="noindex">'),
             ('<main>', '<main>\n<p><b>This is the debugging copy.</b> It loads a logging script, so what this page says about network requests is true only of '
                        '<a href="./">the normal page</a>.</p>'),
             ('$("save-page").href = location.href.split("#")[0];', '$("save-page").href = "index.html";')]:
    assert a in log, a
    log = log.replace(a, b, 1)
(web / 'log.html').write_text(log)
(web / 'build.json').write_text(json.dumps({'build': BUILD}) + '\n')
print(f'{web / "index.html"}: {(web / "index.html").stat().st_size:,} bytes')
