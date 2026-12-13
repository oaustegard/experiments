"""Build the patched Arcward mirror served at austegard.com/experiments/arcward-webkit-fix/web/play/.

Input: a crawl of https://arcward.app (index.html, assets/, surfaces, models). Output: web/play/.
Changes to the deployed build:
  1. the WebKit fix: drop the early return before workgroupBarrier() in buildMultiScatter;
  2. root-absolute /assets/ URLs rewritten under BASE, and BASE accepted wherever the app
     checks for the root path "/" (the app assumes it is served at /);
  3. models/ and surfaces/ base URLs point at R2 (upload assets/models and assets/surfaces to
     austegard-media at models/arcward-webkit-fix/play/assets/ after a rebuild, then delete them from web/play);
  4. a diagnostics prelude in every JS file and a status badge, relay logging and a
     cross-origin-isolation service worker in index.html.
"""
import json, re, shutil, sys
from pathlib import Path

R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/arcward-webkit-fix/play/assets/"
BASE = "/experiments/arcward-webkit-fix/web/play/"
SRC, OUT = Path(sys.argv[1]), Path(sys.argv[2])
HERE = Path(__file__).parent

OLD = "  let dim = textureDimensions(msOut);\n  if (wg.x >= dim.x || wg.y >= dim.y) {\n    return;\n  }\n"
NEW = ("  let dim = textureDimensions(msOut);\n"
       "  // WebKit fix (austegard.com/experiments/arcward-webkit-fix): no early return before the barrier.\n")
ABS = re.compile(r"""([`"'(])/assets/""")
# A worker entry chunk ends by starting its worker: X(async()=>{let ... start<Name>Worker ...}).
RBOOT = re.compile(r"([A-Za-z_$][\w$]*)\(async\(\)=>\{let(?=[^}]{0,40}?\bstart(\w+)Worker\b|\[[\s\S]{0,2000}?\{start(\w+)Worker:)")
ROOT = re.compile(r"([A-Za-z_$][\w$]*)===`/`\|\|\1===``")

if OUT.exists():
    shutil.rmtree(OUT)
shutil.copytree(SRC / "assets", OUT / "assets")
# arcward.app serves 23 audio worklets as raw TypeScript (video/mp2t, nosniff); they fail to
# load there too. GitHub Pages would not ship .ts, so drop them: they 404 here instead.
for p in (OUT / "assets").glob("*.ts"):
    p.unlink()
shutil.copy(SRC / "icon.svg", OUT / "icon.svg")
# Home-screen installs start at the copy, not at the site root. The scope stays "/" because
# the game's own addresses are /r/... and /w/... (the site's 404 page sends those to the copy).
man = json.loads((SRC / "manifest.webmanifest").read_text())
assert man["start_url"] == "/" and man["id"] == "/", man
man["id"] = man["start_url"] = BASE
man["name"] += " (WebKit-fix copy)"
for ic in man.get("icons", []):
    ic["src"] = BASE + ic["src"].lstrip("/")
(OUT / "manifest.webmanifest").write_text(json.dumps(man, indent=2) + "\n")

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
    # Each worker's entry chunk starts the worker when it is evaluated, and a chunk it loads
    # imports it back. WebKit evaluates the worker script and that import as two modules
    # (seen on an iPhone: two renderers and two GPU devices on one canvas), so the worker
    # starts twice. Start it only on the first evaluation in each worker.
    if p.name.startswith(("render-", "sim-", "worldgen-", "start-view-")) and "Worker" in s:
        def guard(m):
            name = m.group(2) or m.group(3)
            k = "__awBoot" + name
            return ("(((globalThis.%s=(globalThis.%s||0)+1)>1)?(globalThis.__awNote&&globalThis.__awNote(`%s worker entry evaluated ${globalThis.%s} times; extra start skipped`),()=>{}):%s)(async()=>{let"
                    % (k, k, name, k, m.group(1)))
        s, n = RBOOT.subn(guard, s)
        rboot += n
    if p.suffix == ".js":
        s = prelude + s
    # Textures and models live on R2 (Pages would otherwise ship ~135 MB): point their base URLs there.
    s = s.replace("`" + BASE + "assets/models/`", "`" + R2 + "models/`").replace("`" + BASE + "assets/surfaces/`", "`" + R2 + "surfaces/`")
    p.write_text(s)
assert patched == 1, f"expected the shader once, patched {patched}"
assert rooted == 2, f"expected two root-path checks, patched {rooted}"
assert rboot == 4, f"expected four worker starts (render, sim, worldgen, start-view), patched {rboot}"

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
