"""Puts the COBOL, both compilers and the page into one HTML file. build.sh runs it.

  python3 make_page.py WORK BUILD    WORK is ../work, and WORK/browser holds what build.sh made
"""
import base64, json, lzma, os, pathlib, re, subprocess, sys

HERE, WORK, BUILD = pathlib.Path(__file__).resolve().parent, pathlib.Path(sys.argv[1]).resolve(), sys.argv[2]
B, COBOL = WORK / 'browser', HERE.parent
PROGRAMS = ('RAVEN', 'DARKROOM')


def replace_once(text, old, new):
    assert text.count(old) == 1, old
    return text.replace(old, new)


# The C headers that the two programs include, under short names
sysroot = WORK / 'emsdk/upstream/emscripten/cache/sysroot/include'
clang_headers = next((WORK / 'emsdk/upstream/lib/clang').glob('*/include'))
headers = {}
for p in PROGRAMS:
    for name in re.findall(r'(\S+\.(?:h|def))\b', (B / f'{p}.dep').read_text()):
        f = pathlib.Path(name)
        for folder, short in ((sysroot, 'sys'), (clang_headers, 'clang'), (WORK / 'wasm/include', 'cob'), (WORK / 'src-wasm', 'cob')):
            if f.is_relative_to(folder):
                at = headers
                *folders, last = (short, *f.relative_to(folder).parts)
                for d in folders:
                    at = at.setdefault(d, {})
                at[last] = f.read_text()
                break
        else:
            assert f.name.startswith(p), f'where does {f} belong?'
config = {f: (WORK / 'native/share/gnucobol/config' / f).read_text() for f in ('default.conf', 'runtime.cfg', 'default.ttbl')}

# One library with only the parts that the programs use
AR = str(WORK / 'emsdk/upstream/bin/llvm-ar')
libraries = {'libcob.a': WORK / 'src-wasm/libcob/.libs/libcob.a', 'libgmp.a': WORK / 'wasm/lib/libgmp.a'}
used = {}
for p in PROGRAMS:
    for lib, part in re.findall(r'(\S+\.a)[(:]([^):\s]+\.o)', (B / f'{p}.map').read_text()):
        used.setdefault(os.path.basename(lib), set()).add(part)
parts = []
for lib, names in sorted(used.items()):
    folder = B / 'parts' / lib
    folder.mkdir(parents=True, exist_ok=True)
    subprocess.run([AR, 'x', str(libraries.get(lib, WORK / 'emsdk/upstream/emscripten/cache/sysroot/lib/wasm32-emscripten' / lib)), *sorted(names)], cwd=folder, check=True)
    for n in names:
        (folder / n).replace(folder / f'{lib[3:-2]}-{n}')
        parts.append(str(folder / f'{lib[3:-2]}-{n}'))
(B / 'runtime.a').unlink(missing_ok=True)
subprocess.run([AR, 'rcsD', str(B / 'runtime.a'), *sorted(parts)], check=True)

# The archive: Clang must come last, see compiler.js
gen = B / 'clang/gen'
archive = [('headers.json', json.dumps(headers).encode()), ('config.json', json.dumps(config).encode()), ('runtime.a', (B / 'runtime.a').read_bytes()),
           ('cobc.wasm', (B / 'cobc.wasm').read_bytes()), *((f'llvm.core{n}.wasm', (gen / f'llvm.core{n}.wasm').read_bytes()) for n in ('2', '3', '4', ''))]
packed = B / 'tools.xz'
joined = b''.join(data for _, data in archive)
if not packed.exists() or lzma.decompress(packed.read_bytes()) != joined:
    print('Packing the compilers')
    packed.write_bytes(lzma.compress(joined, check=lzma.CHECK_CRC32, filters=[dict(id=lzma.FILTER_LZMA2, preset=9 | lzma.PRESET_EXTREME, dict_size=64 << 20)]))

# YoWASP's loader fetches its files; here they come out of the archive. It also copied a whole file on every write, which took
# minutes for a file of 100 MB.
loader = (gen / 'bundle.js').read_text()
a, b = loader.index('var modules = async (fetch3)'), loader.index('var totalSize =')
loader = loader[:a] + 'var modules = async () => self.CLANG_MODULES;\nvar filesystem = async () => ({});\n' + loader[b:]
a, b = loader.index('    const newData = new Uint8Array(Math.max(this.file.data.length, offset + contents.length));'), loader.index('    this.offset += BigInt(contents.length);')
loader = loader[:a] + '''    const file = this.file, size = Math.max(file.data.length, offset + contents.length);
    if (file.room === undefined || file.data.buffer !== file.room || size > file.room.byteLength) {
      file.room = new ArrayBuffer(Math.max(65536, 2 * size));
      new Uint8Array(file.room).set(file.data);
    }
    file.data = new Uint8Array(file.room, 0, size);
    file.data.set(contents, offset);
''' + loader[b:]
loader = loader[:loader.rindex('export {')] + 'self.runLLVM = runLLVM;\n'
loader = '(() => {\n' + loader.replace('import.meta.url', '"blob:"') + '})();\n'

# xzwasm fetches a data: address, which the page forbids
xz = replace_once((B / 'xzwasm/dist/package/xzwasm.js').read_text(), 'await (await fetch(_dist_native_xzwasm_wasm__WEBPACK_IMPORTED_MODULE_0__)).arrayBuffer()',
                  'Uint8Array.from(atob(_dist_native_xzwasm_wasm__WEBPACK_IMPORTED_MODULE_0__.split(",")[1]), c => c.charCodeAt(0))')
# It also passes on views of a buffer that it then writes over
xz = replace_once(xz, 'controller.enqueue(nextOutputResult.outChunk)', 'controller.enqueue(nextOutputResult.outChunk.slice())')
# The start-up code is the same for both programs but for the name. It also remembers strings below an address that depends on the program.
start = re.sub(r'ptr < \d+', 'ptr < 0', (B / 'start-RAVEN.js').read_text())
assert re.sub(r'ptr < \d+', 'ptr < 0', (B / 'start-DARKROOM.js').read_text()).replace('DARKROOM', 'RAVEN') == start

page = (HERE / 'page.template').read_text()
sources = {p: (COBOL / f'{p}.cob').read_text() for p in PROGRAMS}
fill = {'WORKER_JS': (COBOL / 'worker.js').read_text(), 'RUN_JS': (COBOL / 'run.js').read_text(),
        'COMPILER_JS': xz + '\n' + (B / 'cobc.js').read_text() + '\n' + loader + (HERE / 'compiler.js').read_text(),
        'START_JS': start, 'RAVEN_COB': sources['RAVEN'], 'DARKROOM_COB': sources['DARKROOM'],
        'INDEX': json.dumps([(n, len(d)) for n, d in archive]), 'TOOLS': base64.b64encode(packed.read_bytes()).decode() + '\n',
        'RAVEN_LINES': f'{sources["RAVEN"].count(chr(10)):,}', 'BUILD': BUILD}
for name, text in fill.items():
    assert '</script' not in text.lower() and '<!--' not in text, name
fill['PAGE_SIZE'] = f'{(len(page.encode()) + sum(len(t.encode()) for t in fill.values())) / 1e6:.0f} MB'
text = re.sub(r'\{\{(\w+)\}\}', lambda m: fill[m[1]], page)
web = HERE / 'web'
web.mkdir(exist_ok=True)
(web / 'index.html').write_text(text)
(web / 'build.json').write_text(json.dumps({'build': BUILD}) + '\n')
(web / 'log.html').write_text((HERE / 'log.template').read_text().replace('{{BUILD}}', BUILD))
size = (web / 'index.html').stat().st_size
print(f'{web / "index.html"}: {size:,} bytes')
assert size < 25 << 20, 'the web host takes files of up to 25 MiB'
