"""Build the experiments site (https://experiments.austegard.com/, Cloudflare Pages) from pages.json.

  python3 _lib/pages_site.py [OUT]     (default OUT: _site)

Copies each listed file, or each listed directory's web files, to the same
relative path under OUT, so a page keeps working with its relative links. Writes
OUT/index.html (the listing), OUT/sitemap.xml and OUT/pages.json (every listed
page with its title, blurb and `tags`, read by the austegard.com search crawler
and by that site's build_tools.py, which rolls the tags up into its facets) and
OUT/404.html, and copies the site icons in _lib/site-icons/ to OUT. Exits 1 when a listed path does not exist or an entry has neither
`path` nor `url`, so a stale manifest fails CI instead of shipping a dead link.
An entry with `url` and `moved_from` (the directory this site used to serve it
from) also gets a redirect from its old address, in OUT/_redirects.

Coverage: every experiment directory named `web` that holds an HTML file must be
listed (a `path` inside it or containing it, or a `url` entry with the same
`experiment`) or named under pages.json's `unlisted` with the reason it is not
a page for readers. The build warns about the rest (a ::warning:: annotation in
CI) and `test_every_web_dir_is_listed` fails on them.
"""
import html, json, os, re, shutil, sys, urllib.request
from xml.sax.saxutils import escape as xml_escape
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = {".html", ".htm", ".js", ".mjs", ".css", ".json", ".png", ".jpg", ".jpeg", ".gif", ".svg",
       ".webp", ".avif", ".ico", ".woff", ".woff2", ".ttf", ".otf", ".wasm", ".mp3", ".mp4", ".webm", ".txt", ".bin",
       ".traineddata", ".pdf", ".gz", ".ktx2", ".glb", ".webmanifest", ".wgsl",
       ".php"}  # php-in-cobol/web/examples: sources the page fetches, served as static files
MAX_FILE = 25 * 1024 * 1024  # Cloudflare Pages rejects files over 25 MiB


SITE = "https://experiments.austegard.com/"
HOME = "https://austegard.com"  # the main site, whose CSS, fonts and scripts the index page borrows
# The site was served at austegard.com/experiments/ until 2026-12-19. Pages still name that origin (og:image,
# relay.js) or its root-relative path (the arcward player's Vite base), so the build points them at SITE.
OLD_ABS = re.compile(r"https?://(?:www\.)?austegard\.com/experiments/")
OLD_REL = re.compile(r"""(?<=["'`(])/experiments/""")
# experiment27, the 2027 experiments repo, serves its own pages at experiment27.austegard.com. This site's index
# lists both sets, so the build merges the pages.json that experiment27 commits to its main branch.
SET_2027 = "https://experiment27.austegard.com/"
SET_2027_PAGES = "https://raw.githubusercontent.com/oaustegard/experiment27/main/pages.json"
TEXT = {".html", ".htm", ".js", ".mjs", ".css", ".json", ".webmanifest", ".svg", ".txt"}


def rehost(text):
    """Point references to the old austegard.com/experiments/ location at SITE."""
    if "/experiments/" not in text:
        return text
    return OLD_REL.sub("/", OLD_ABS.sub(SITE, text))


def slug_of(e):
    return e.get("slug") or e.get("experiment", "")


def og_rel(e):
    """Path, relative to the repo root and the site, of the entry's link-preview image."""
    return e.get("image") or f"og/{slug_of(e)}.jpg"


def og_tags(e):
    d = html.escape(e.get("blurb", ""), quote=True)
    t = html.escape(e.get("title", ""), quote=True)
    return (f'<meta property="og:type" content="website">\n<meta property="og:title" content="{t}">\n'
            f'<meta property="og:description" content="{d}">\n<meta property="og:image" content="{SITE}{og_rel(e)}">\n'
            f'<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n'
            f'<meta property="og:image:alt" content="{t}">\n<meta name="twitter:card" content="summary_large_image">\n')


def add_og(text, e):
    """Insert Open Graph tags into a page that declares no og:image, inside <head> so the doctype stays first."""
    if "og:image" in text:
        return text
    tags = og_tags(e)
    for pat in (r"<head[^>]*>", r"<html[^>]*>", r"<!doctype[^>]*>"):
        m = re.search(pat, text, re.I)
        if m:
            return text[:m.end()] + "\n" + tags + text[m.end():]
    return tags + text


def copy_file(src, out, entry=None):
    """Copy one file; an HTML page with no charset declaration gets one, or browsers read UTF-8 as Windows-1252.
    A listed HTML page with no og:image gets the entry's Open Graph tags."""
    out.parent.mkdir(parents=True, exist_ok=True)
    if src.suffix.lower() in (".html", ".htm"):
        text = src.read_text(encoding="utf-8")
        if entry is not None:
            text = add_og(text, entry)
        if "charset" not in text[:2048].lower():
            text = '<meta charset="utf-8">\n' + text
        out.write_text(rehost(text), encoding="utf-8")
    elif src.suffix.lower() in TEXT and src.stat().st_size < 4 << 20:
        try:
            text = src.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            shutil.copy2(src, out); return
        out.write_text(rehost(text), encoding="utf-8")
    else:
        shutil.copy2(src, out)


def copy_dir(src, dst, entry=None):
    n = 0
    for f in sorted(src.rglob("*")):
        if f.is_file() and f.suffix.lower() in WEB and not any(p.startswith((".", "_", "__")) for p in f.relative_to(src).parts):
            if f.stat().st_size > MAX_FILE:
                raise SystemExit(f"pages: {f.relative_to(ROOT)} is over {MAX_FILE >> 20} MB")
            copy_file(f, dst / f.relative_to(src), entry); n += 1
    return n


SKIP_DIRS = {"node_modules", ".venv", "venv", "__pycache__", "results", "out"}


def web_dirs():
    """Outermost directories named `web` under an experiment that hold at least one .html file, as repo-relative paths."""
    found = []
    for top in sorted(ROOT.iterdir()):
        if not top.is_dir() or top.name.startswith((".", "_")):
            continue
        for dirpath, dirnames, filenames in os.walk(top):
            dirnames[:] = sorted(d for d in dirnames if not d.startswith((".", "_")) and d not in SKIP_DIRS)
            if Path(dirpath).name == "web":
                dirnames[:] = []  # outermost only: web/demo belongs to web
                if any(Path(dirpath).rglob("*.htm*")):
                    found.append(Path(dirpath).relative_to(ROOT).as_posix())
    return found


def unlisted_web_dirs(manifest=None):
    """Web directories with an HTML file that pages.json neither lists nor names under `unlisted`."""
    manifest = manifest or json.loads((ROOT / "pages.json").read_text(encoding="utf-8"))
    paths, url_exps = [], set()
    for e in manifest["pages"]:
        if "url" in e:
            url_exps.add(e.get("experiment", ""))
        p = e.get("path") or []
        paths += [x.rstrip("/") for x in ([p] if isinstance(p, str) else p)]
    skip = set(manifest.get("unlisted", {}))
    def covered(w):
        return (w in skip or w.split("/")[0] in url_exps
                or any(p == w or p.startswith(w + "/") or w.startswith(p + "/") for p in paths))
    return [w for w in web_dirs() if not covered(w)]


def redirects(manifest):
    """Lines of Cloudflare Pages' _redirects file: the old address of each page that moved off this site, and every
    path below it, go to the new one. Cloudflare keeps the query string and browsers keep the hash."""
    lines = []
    for e in manifest["pages"]:
        if "url" in e and e.get("moved_from"):
            old = "/" + e["moved_from"].strip("/")
            lines += [f"{old} {e['url']} 301", f"{old}/* {e['url'].rstrip('/')}/:splat 301"]
    return lines


def isolation_headers(manifest):
    """Lines of Cloudflare Pages' `_headers` file. An entry with `"isolate": true` is served cross-origin isolated,
    so `SharedArrayBuffer` exists and onnxruntime-web runs wasm threads. This site is Cloudflare Pages, which sends
    headers; the service-worker workaround (`kokoro-web/web/coi.js`, for GitHub Pages, which cannot) costs every
    first visit a reload. Isolation is opt-in per page, never site-wide: `require-corp` blocks any cross-origin
    subresource that arrives without CORS or CORP, which would break the pages that load CDN scripts plainly.
    """
    lines = []
    for e in manifest["pages"]:
        if not e.get("isolate"):
            continue
        if "url" in e:  # hosted elsewhere: this site serves nothing to put a header on
            raise SystemExit(f"pages: {e['title']!r} sets isolate but is a `url` entry served elsewhere")
        path = "/" + str(e["path"]).strip("/")
        # One rule only. `/<path>/*` already matches the directory itself, and a second `/<path>/` rule
        # matching the same response makes Cloudflare send each header twice; a browser reads the pair as
        # the single value "require-corp, require-corp", which is not a valid token, so isolation silently
        # goes off. Measured: duplicated, `crossOriginIsolated` is false.
        lines += [f"{path}/*", "  Cross-Origin-Opener-Policy: same-origin",
                  "  Cross-Origin-Embedder-Policy: require-corp"]
    return lines


def pages_2027():
    """experiment27's listed pages (title, blurb, url, image, added), or None when its pages.json cannot be read:
    the index then says so instead of showing an empty 2027 set."""
    req = urllib.request.Request(SET_2027_PAGES, headers={"User-Agent": "experiments pages_site.py"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            pages = json.loads(r.read().decode("utf-8")).get("pages", [])
    except Exception as e:  # noqa: BLE001
        msg = f"cannot read {SET_2027_PAGES} ({e}); the index lists no 2027 pages"
        print(f"::warning::{msg}" if os.environ.get("GITHUB_ACTIONS") else f"pages: warning: {msg}", file=sys.stderr)
        return None
    return [dict(e, repo="experiment27") for e in pages if e.get("url") and e.get("title")]


def image_url(e):
    """The entry's link-preview image as an absolute URL (experiment27 entries carry one already)."""
    rel = og_rel(e)
    return rel if rel.startswith("https://") else SITE + rel


def sitemap_and_index(rows):
    """sitemap.xml of the HTML pages served here, and pages.json of every listed page with its title,
    blurb and tags."""
    urls, pages = [SITE], []
    for e, links, ext in rows:
        for i, link in enumerate(links):
            page = ext or link.endswith(("/", ".html", ".htm"))
            if i and not page:
                continue  # a script or data file listed after the page
            u = link if ext else SITE + link
            if not ext:
                urls.append(u)
            pages.append({"url": u, "title": e["title"], "blurb": e.get("blurb", ""), "experiment": e.get("experiment", ""),
                          "added": e.get("added"), "image": image_url(e), "external": ext, "primary": i == 0,
                          "repo": e.get("repo", "experiments"), "tags": e.get("tags", [])})
    xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    xml += [f"  <url><loc>{xml_escape(u)}</loc></url>" for u in dict.fromkeys(urls)]
    xml.append("</urlset>")
    return "\n".join(xml) + "\n", json.dumps({"pages": pages}, ensure_ascii=False, indent=1) + "\n"


def build(out):
    manifest = json.loads((ROOT / "pages.json").read_text(encoding="utf-8"))
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    errors, rows = [], []
    for e in manifest["pages"]:
        title, exp = e.get("title", "?"), e.get("experiment", "")
        img = ROOT / og_rel(e)
        if not img.is_file():
            errors.append(f"{title}: no link-preview image at {og_rel(e)} (node _lib/og_cards.mjs)")
        else:
            copy_file(img, out / og_rel(e))
        if "url" in e:
            rows.append((e, [e["url"]], True)); continue
        paths = e.get("path")
        if not paths:
            errors.append(f"{title}: needs `path` or `url`"); continue
        paths = [paths] if isinstance(paths, str) else paths
        links = []
        for rel in paths:
            src = ROOT / rel
            if not src.exists():
                errors.append(f"{title}: {rel} does not exist"); continue
            if src.is_dir():
                if not (src / "index.html").exists():
                    errors.append(f"{title}: directory {rel} has no index.html"); continue
                copy_dir(src, out / rel, e); links.append(rel.rstrip("/") + "/")
            else:
                copy_file(src, out / rel, e); links.append(rel)
        if links:
            rows.append((e, links, False))
    new = pages_2027()
    rows += [(e, [e["url"]], True) for e in new or []]
    if errors:
        print("pages: manifest errors\n  " + "\n  ".join(errors), file=sys.stderr)
        raise SystemExit(1)
    for icon in (ROOT / "_lib" / "site-icons").iterdir():  # favicon.ico at the root also serves pages that link none
        shutil.copy2(icon, out / icon.name)
    index_card = ROOT / "og" / "index.jpg"  # the index page's own link preview (node _lib/og_cards.mjs --only index)
    if index_card.is_file():
        copy_file(index_card, out / "og" / "index.jpg")
    else:
        raise SystemExit("pages: the index page has no link-preview image at og/index.jpg "
                         "(NODE_PATH=$(npm root -g) node _lib/og_cards.mjs --only index)")
    # Without a top-level 404.html, Cloudflare Pages serves index.html with status 200 for every missing path.
    (out / "404.html").write_text(NOT_FOUND, encoding="utf-8")
    (out / "_redirects").write_text("\n".join(redirects(manifest)) + "\n", encoding="utf-8")
    iso = isolation_headers(manifest)
    if iso:
        (out / "_headers").write_text("\n".join(iso) + "\n", encoding="utf-8")
    (out / "index.html").write_text(index_html(rows, new is not None), encoding="utf-8")
    sitemap, index = sitemap_and_index(rows)
    (out / "sitemap.xml").write_text(sitemap, encoding="utf-8")
    (out / "pages.json").write_text(index, encoding="utf-8")
    for w in unlisted_web_dirs(manifest):
        msg = f"{w} has an HTML page but no pages.json entry: list it, or name it under `unlisted` with a reason"
        print(f"::warning::{msg}" if os.environ.get("GITHUB_ACTIONS") else f"pages: warning: {msg}", file=sys.stderr)
    files = sum(1 for _ in out.rglob("*") if _.is_file())
    size = sum(f.stat().st_size for f in out.rglob("*") if f.is_file())
    print(f"pages: {len(rows)} entries, {files} files, {size / 1e6:.1f} MB -> {out}")


def index_html(rows, have_2027=True):
    """The Experiments page, in austegard.com's own style (its CSS, fonts and scripts load from the same origin):
    every listed page newest first, with the order control of the site's district pages, then the experiments'
    directories on GitHub. This page is also the Experiments district of austegard.com; the site has no other."""
    esc = html.escape
    rows = sorted(rows, key=lambda r: r[0].get("title", "").lower())
    rows = sorted(rows, key=lambda r: r[0].get("added") or "9999-99-99", reverse=True)

    def item(e, links, ext):
        href = links[0]
        if e.get("repo") == "experiment27":
            mark = ' <span class="ext-mark" title="From experiment27, the 2027 set">2027</span>'
        elif ext:
            mark = ' <span class="ext-mark" title="Hosted elsewhere on the site">&#8599;</span>'
        else:
            mark = ""
        return (f'      <li data-added="{esc(e.get("added") or "")}"><a href="{esc(href)}">'
                f'<img class="thumb" src="{esc(og_rel(e))}" alt="" width="1200" height="630" loading="lazy" decoding="async">'
                f'<span class="nm">{esc(e["title"])}{mark}</span><span class="sub">{esc(e.get("blurb", ""))}</span></a></li>')

    items = "\n".join(item(*r) for r in rows)
    dirs = sorted({r[0].get("experiment", "") for r in rows if r[0].get("repo") != "experiment27"} - {""})
    n27 = sum(1 for r in rows if r[0].get("repo") == "experiment27")
    sets = (f'<a href="{SET_2027}">2027, from oaustegard/experiment27</a> ({n27} so far)' if have_2027 else
            f'<a href="{SET_2027}">2027, from oaustegard/experiment27</a> (its list could not be read at this build)')
    writeups = "\n".join(f'      <li><a class="ext" rel="noopener" href="https://github.com/oaustegard/experiments/tree/main/{esc(d)}/">{esc(d)}</a></li>' for d in dirs)
    n = len(rows)
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="ai-disclosure" content="ai-assisted">
<title>Experiments | Oskar Austegard</title>
<meta name="description" content="Every interactive page from the oaustegard/experiments repository, newest first: in-browser models on hand-written WebGPU kernels, WebGPU toys, audio, SVG animation and math notes.">
<meta property="og:type" content="website">
<meta property="og:title" content="Experiments">
<meta property="og:description" content="Every interactive page from the oaustegard/experiments repository, newest first.">
<meta property="og:image" content="{SITE}og/index.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#f0f1eb" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#12140f" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="{HOME}/fonts/fraunces-roman.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="{HOME}/fonts/dm-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{HOME}/styles/style.css">
<style>.ext-mark{{color:var(--dim,#6b7069);font-weight:400}}</style>
<script src="{HOME}/scripts/weather.js" defer></script>
</head>
<body data-sheet="band" style="--band-h:200px">
<a class="skip" href="#main">Skip to the content</a>
<header class="sheet-bar">
  <div class="in">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="{HOME}/"><b lang="nb">Kartblad</b> Flat&oslash;y</a><span class="sep" aria-hidden="true">/</span><a href="{HOME}/tools.html">Tools</a><span class="sep" aria-hidden="true">/</span><span aria-current="page">Experiments</span></nav>
    <p class="coords">60.537&deg; N 5.269&deg; E</p>
  </div>
</header>

<main id="main">
  <div class="in sec-end">
    <header class="page-head">
      <p class="kicker"><b lang="nb">Distrikt</b> &middot; District</p>
      <h1>Experiments</h1>
      <p class="lede">Every interactive page from the experiments repos, newest first: {n} of them</p>
    </header>
    <p class="measure">Two sets of experiments with Muninn: models running in the browser on hand-written WebGPU kernels, WebGPU toys, audio, SVG animation and math notes. They are {sets}, marked 2027 below, and 2026, from <a class="ext" rel="noopener" href="https://github.com/oaustegard/experiments">oaustegard/experiments</a>. This list is rebuilt on each push to the 2026 repository and every hour. &#8599; marks a page that lives elsewhere on austegard.com; the 2026 experiments&rsquo; writeups, code and data are in their directories, listed under Writeups.</p>
    <div class="sort-ctl" role="group" aria-label="Order of the experiments" hidden><span class="kicker">Order</span><button type="button" data-sort="new" aria-controls="tools-list" aria-pressed="true">Newest</button><button type="button" data-sort="az" aria-controls="tools-list" aria-pressed="false">A&ndash;Z</button></div>
    <ul class="place-list" id="tools-list">
{items}
    </ul>
    <script src="{HOME}/scripts/sort-list.js" defer></script>

    <h2 id="h-readmes">Writeups</h2>
    <p class="measure">Each experiment&rsquo;s directory on GitHub, with its writeup, code and data.</p>
    <ul class="t-list t-cols">
{writeups}
    </ul>
  </div>
</main>
<footer class="site-foot">
  <svg class="oscar" viewBox="0 0 64 40" role="img" aria-label="Scram!"><svg x="0" y="0" width="64" height="64" viewBox="0 0 16 16"><use href="#oscar"/></svg></svg>
  <div class="in">
    <div class="foot-row">
      <p><a href="{HOME}/">austegard.com</a> &middot; <a href="{HOME}/tools.html">Tools</a> &middot; <a href="{HOME}/blog/">Blog</a> &middot; <a href="{HOME}/feed.xml">Feed</a></p>
      <p class="attrib">Kartdata &copy; Kartverket (CC BY 4.0)</p>
    </div>
  </div>
  <svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><symbol id="oscar" viewBox="0 0 16 16" shape-rendering="crispEdges"><path fill="var(--fur)" d="M4 0h8v1H4zM2 1h12v1H2zM1 2h14v1H1zM0 3h16v6H0zM1 9h14v5H1zM2 14h12v1H2zM4 15h8v1H4z"/><path fill="var(--fur-d)" d="M9 2h1v1H9zM0 5h1v1H0zM15 6h1v1h-1zM2 8h1v1H2zM5 8h6v1H5zM13 8h1v1h-1zM5 14h1v1H5zM10 14h1v1h-1zM12 14h1v1h-1z"/><path fill="var(--fur-l)" d="M4 1h1v1H4zM10 1h1v1h-1zM2 2h1v1H2zM12 2h1v1h-1zM14 13h1v1h-1zM3 14h1v1H3z"/><path fill="var(--brow)" d="M3 3h2v1H3zM11 3h2v1h-2zM4 4h3v1H4zM9 4h3v1H9z"/><path fill="var(--eye)" d="M3 5h4v1H3zM9 5h4v1H9zM3 6h1v2H3zM6 6h1v2H6zM9 6h1v2H9zM12 6h1v2h-1z"/><path fill="var(--dark)" d="M4 6h2v2H4zM10 6h2v2h-2zM2 9h12v1H2zM2 10h3v1H2zM11 10h3v1h-3zM2 11h2v2H2zM12 11h2v2h-2zM3 13h2v1H3zM11 13h2v1h-2zM6 14h4v1H6z"/><path fill="var(--o-tongue)" d="M5 10h6v1H5zM4 11h8v2H4zM5 13h6v1H5z"/></symbol></svg>
</footer>
</body>
</html>
"""


NOT_FOUND = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Not found | Experiments</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem}</style>
</head>
<body>
<h1>Not found</h1>
<p>There is no page at this address. The <a href="/">Experiments index</a> lists every page.</p>
</body>
</html>
"""


if __name__ == "__main__":
    build(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "_site")
