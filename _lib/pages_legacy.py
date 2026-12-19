"""Build the frozen redirect site left at the old address, austegard.com/experiments/ (GitHub Pages).

  python3 _lib/pages_legacy.py OUT     (builds the current site first, then rewrites it into OUT)

The experiments site moved to https://experiments.austegard.com/ on 2026-12-19. Every HTML page of the current
build becomes a stub at its old path that forwards to the same path on the new host, keeping the query and hash,
and keeps its Open Graph tags so a link card for an old URL still renders. Other files are copied as they are,
so a page elsewhere that loads a script or image from the old path keeps working. 404.html forwards any other
path. .github/workflows/pages-legacy.yml deploys this once; nothing redeploys it afterwards.
"""
import html, re, shutil, sys, tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from _lib.pages_site import SITE, build  # noqa: E402

META = re.compile(r'<meta\s+(?:property="og:[^"]*"|name="twitter:[^"]*")[^>]*>', re.I)
TITLE = re.compile(r"<title[^>]*>(.*?)</title>", re.I | re.S)

FORWARD = """<script>(function(){{var p=location.pathname.replace(/^\\/experiments(\\/|$)/,"/");
location.replace("{base}"+p.replace(/^\\//,"")+location.search+location.hash);}})();</script>"""


def stub(text, new_url):
    t = TITLE.search(text)
    title = t.group(1).strip() if t else "Moved"
    metas = "\n".join(dict.fromkeys(META.findall(text)))
    u = html.escape(new_url, quote=True)
    return (f'<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>{title}</title>\n'
            f'<link rel="canonical" href="{u}">\n<meta http-equiv="refresh" content="0; url={u}">\n{metas}\n'
            f'{FORWARD.format(base=SITE)}\n</head>\n<body>\n<p>This page moved to <a href="{u}">{html.escape(new_url)}</a>.</p>\n'
            f'</body>\n</html>\n')


def legacy(site, out):
    if out.exists():
        shutil.rmtree(out)
    n = 0
    for f in sorted(site.rglob("*")):
        if not f.is_file():
            continue
        rel = f.relative_to(site).as_posix()
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if rel == "404.html":
            continue
        if f.suffix.lower() in (".html", ".htm"):
            path = rel[: -len("index.html")] if rel.endswith("index.html") else rel
            dst.write_text(stub(f.read_text(encoding="utf-8"), SITE + path), encoding="utf-8"); n += 1
        else:
            shutil.copy2(f, dst)
    (out / "404.html").write_text(stub("<title>Moved</title>", SITE), encoding="utf-8")
    (out / ".nojekyll").write_text("")
    print(f"pages-legacy: {n} HTML stubs -> {out}")


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "_legacy").resolve()
    with tempfile.TemporaryDirectory() as d:
        build(Path(d) / "site")
        legacy(Path(d) / "site", out)
