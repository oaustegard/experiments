"""Build the patched Arcward mirror served at austegard.com/experiments/arcward-webkit-fix/web/play/.

Input: a crawl of https://arcward.app (index.html, assets/, surfaces, models). Output: web/play/.
Changes to the deployed build:
  1. the WebKit fix: drop the early return before workgroupBarrier() in buildMultiScatter;
  2. root-absolute /assets/ URLs rewritten under BASE, and BASE accepted wherever the app
     checks for the root path "/" (the app assumes it is served at /);
  3. a diagnostics prelude in every JS file and a status badge, relay logging and a
     cross-origin-isolation service worker in index.html.
"""
import re, shutil, sys
from pathlib import Path

BASE = "/experiments/arcward-webkit-fix/web/play/"
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
HERE = Path(__file__).parent

OLD = "  let dim = textureDimensions(msOut);\n  if (wg.x >= dim.x || wg.y >= dim.y) {\n    return;\n  }\n"
NEW = ("  let dim = textureDimensions(msOut);\n"
       "  // WebKit fix (austegard.com/experiments/arcward-webkit-fix): no early return before the barrier.\n")
ABS = re.compile(r"""([`"'(])/assets/""")
RBOOT = re.compile(r"([A-Za-z_$][\w$]*)\(async\(\)=>\{let\[\{absS:")
ROOT = re.compile(r"([A-Za-z_$][\w$]*)===`/`\|\|\1===``")

if OUT.exists():
    shutil.rmtree(OUT)
shutil.copytree(SRC / "assets", OUT / "assets")
# arcward.app serves 23 audio worklets as raw TypeScript (video/mp2t, nosniff); they fail to
# load there too. GitHub Pages would not ship .ts, so drop them: they 404 here instead.
for p in (OUT / "assets").glob("*.ts"):
    p.unlink()
for f in ("icon.svg", "manifest.webmanifest"):
    shutil.copy(SRC / f, OUT / f)

prelude = (HERE / "prelude.js").read_text()
patched = rooted = rboot = 0
for p in sorted((OUT / "assets").rglob("*")):
    if p.suffix not in (".js", ".ts", ".json", ".css"):
        continue
    s = p.read_text()
    if OLD in s:
        s = s.replace(OLD, NEW)
        patched += 1
    s = ABS.sub(lambda m: m.group(1) + BASE + "assets/", s)
    # Vite's preload helper prefixes "assets/..." dependency paths with the base "/".
    s = re.sub(r"function\(([a-z])\)\{return`/`\+\1\}", lambda m: "function(%s){return`%s`+%s}" % (m.group(1), BASE, m.group(1)), s)
    # The app opens a random ring only at "/" and shows "not a ring address" for any other
    # path that is not /r/<ring> or /w/<ring>; treat this copy's own path as "/".
    s, n = ROOT.subn(lambda m: "%s||%s===`%s`||%s===`%sindex.html`" % (m.group(0), m.group(1), BASE, m.group(1), BASE), s)
    rooted += n
    # The render worker's entry chunk starts the worker when it is evaluated, and chunks it
    # imports import it back. If the browser evaluates it a second time (WebKit appears to:
    # two devices and two renderers on one canvas), start the worker only once.
    if "startRenderWorker" in s and "absS" in s:
        s, n = RBOOT.subn(lambda m: "(((globalThis.__awRB=(globalThis.__awRB||0)+1)>1)?(globalThis.__awNote&&globalThis.__awNote(`render worker entry evaluated ${globalThis.__awRB} times; extra start skipped`),()=>{}):%s)(async()=>{let[{absS:" % m.group(1), s)
        rboot += n
    if p.suffix == ".js":
        s = prelude + s
    p.write_text(s)
assert patched == 1, f"expected the shader once, patched {patched}"
assert rooted == 2, f"expected two root-path checks, patched {rooted}"
assert rboot == 1, f"expected one render worker start, patched {rboot}"

html = (SRC / "index.html").read_text()
html = html.replace('href="/manifest.webmanifest"', f'href="{BASE}manifest.webmanifest"')
html = html.replace('href="/icon.svg"', f'href="{BASE}icon.svg"')
html = ABS.sub(lambda m: m.group(1) + BASE + "assets/", html)
m = re.search(r'<script type="module" crossorigin src="([^"]+)"></script>\n?', html)
assert m, "main module tag not found"
html = html.replace(m.group(0), "")
BUILD = sys.argv[3]
head = (HERE / "play-head.html").read_text().replace("__MAIN__", m.group(1)).replace("__BUILD__", BUILD).replace("__BASE__", BASE)
# Relative URLs must resolve under BASE even after the page shows the game a /r/<ring> path.
head = f'<base href="{BASE}">\n' + head
html = html.replace("<head>", "<head>\n" + head, 1)
(OUT / "index.html").write_text(html)
shutil.copy(HERE / "coi-sw.js", OUT / "coi-sw.js")
(OUT / "build.json").write_text('{"build": "%s"}\n' % BUILD)
left = [str(p) for p in OUT.rglob("*.js") if re.search(r"""[`"'(]/assets/""", p.read_text())]
assert not left, left
print("patched shader in 1 file; mirror at", OUT)
