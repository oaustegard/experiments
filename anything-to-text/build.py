#!/usr/bin/env python3
"""
Build web-utilities/anything-to-text.html in oaustegard/oaustegard.github.io from src/.

The page is one self-contained HTML file. src/ holds it in five parts, each of which
can be edited on its own:

  src/shell.html      head, styles, markup, the (i)-popup script; a @@name@@ line marks
                      where each module below goes
  src/router.js       the shared drop zone: sends each file to an engine
  src/ocr.js          images and PDFs (pdf.js text layer, PaddleOCR, Indra, OCRia, ...)
  src/transcribe.js   audio and video (Whisper)
  src/documents.js    Office, ODF, EPUB, HTML, LaTeX, ... (pandoc compiled to WebAssembly)

The page is also edited directly in the site repo, so sync runs both ways:

  build.py            src/ -> page
  build.py --pull     page -> src/, after the page was edited directly
  build.py --check    exit 1 if src/ and the page differ

build.lock records the SHA-256 of the page as of the last build or pull. A build refuses
to overwrite a page that changed since then, and a pull refuses to overwrite src/ that
changed since then, so neither direction drops edits made on the other side. When both
sides changed, merge by hand and pass --force. The page ran 25 commits ahead of src/
between 2026-11-18 and 2026-11-29 before this guard existed.

origin/ keeps the two apps the page was first assembled from (parseimages.aspx and
transcriber.aspx, 2026-06-22). They no longer feed the build; see RESULTS.md.
"""
import argparse
import difflib
import hashlib
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
from _lib.paths import spoke

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / "src"
SHELL = SRC / "shell.html"
LOCK = HERE / "build.lock"
PAGE = spoke("oaustegard.github.io") / "web-utilities/anything-to-text.html"

# (file in src/, the start of the comment line that precedes its <script type="module">)
PARTS = [
    ("router.js", "<!-- ===================== shared router"),
    ("ocr.js", "<!-- ===================== OCR engine: "),
    ("transcribe.js", "<!-- ===================== Transcription engine: "),
    ("documents.js", "<!-- ===================== Document engine: "),
]
OPEN, CLOSE = '<script type="module">\n', "\n</script>\n"


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def assemble():
    doc = SHELL.read_text()
    for name, _ in PARTS:
        slot = OPEN + f"@@{name}@@" + CLOSE
        if doc.count(slot) != 1:
            raise SystemExit(f"src/shell.html: expected one @@{name}@@ slot, found {doc.count(slot)}")
        doc = doc.replace(slot, OPEN + (SRC / name).read_text() + CLOSE)
    return doc


def split(page):
    """Cut the page into the shell and one text per module; the inverse of assemble()."""
    shell, parts = page, {}
    for name, marker in PARTS:
        m = re.search(re.escape(marker) + r"[^\n]*\n" + re.escape(OPEN) + r"(.*?)" + re.escape(CLOSE), shell, re.S)
        if not m:
            raise SystemExit(f"page: no module after a line starting {marker!r}")
        if "@@" in m.group(1):
            raise SystemExit(f"page: {name} contains '@@', which the shell uses for slots")
        parts[name] = m.group(1)
        shell = shell[: m.start(1)] + f"@@{name}@@" + shell[m.end(1):]
    return shell, parts


def read_lock():
    return LOCK.read_text().split()[0] if LOCK.exists() else None


def write_lock(page):
    LOCK.write_text(sha(page) + "  web-utilities/anything-to-text.html at the last build or pull\n")


def show_diff(a, b, a_name, b_name, limit=40):
    lines = list(difflib.unified_diff(a.splitlines(), b.splitlines(), a_name, b_name, lineterm="", n=1))
    for line in lines[:limit]:
        print(line)
    if len(lines) > limit:
        print(f"... {len(lines) - limit} more diff lines")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--pull", action="store_true", help="write src/ from the page")
    mode.add_argument("--check", action="store_true", help="exit 1 if src/ and the page differ")
    ap.add_argument("--force", action="store_true", help="overwrite even when the other side changed since the last sync")
    args = ap.parse_args()

    if not PAGE.exists():
        raise SystemExit(f"no page at {PAGE}: check out oaustegard.github.io and point EXPERIMENTS_SPOKES_ROOT at its parent")
    page = PAGE.read_text()
    built = assemble() if SHELL.exists() else None  # None: src/ is empty, so only --pull can run
    lock = read_lock()
    if built is None and not args.pull:
        raise SystemExit("src/ is empty: run build.py --pull to fill it from the page")

    if args.check:
        if built == page:
            print(f"in sync: src/ builds {PAGE} exactly ({len(page)} chars)")
            return 0
        print(f"OUT OF SYNC: src/ does not build {PAGE}")
        show_diff(built, page, "built from src/", "page")
        return 1

    if built == page:
        write_lock(page)
        print(f"already in sync ({len(page)} chars); build.lock updated")
        return 0

    if args.pull:
        if built is not None and lock != sha(built) and not args.force:
            print("refusing to pull: src/ changed since the last sync, so the page would overwrite those edits.\n"
                  "Build them first, or merge by hand and rerun with --force.")
            return 1
        shell, parts = split(page)
        SHELL.write_text(shell)
        for name, text in parts.items():
            (SRC / name).write_text(text)
        if assemble() != page:
            raise SystemExit("pull did not round-trip: src/ no longer builds the page exactly")
        write_lock(page)
        print(f"pulled {PAGE} into src/ (" + ", ".join(f"{n} {len(t)}" for n, t in parts.items()) + " chars)")
        return 0

    if lock != sha(page) and not args.force:
        print(f"refusing to build: {PAGE} was edited since the last sync, and building would drop those edits.\n"
              "Run build.py --pull first, or merge by hand and rerun with --force.")
        show_diff(built, page, "built from src/", "page")
        return 1
    PAGE.write_text(built)
    write_lock(built)
    print(f"wrote {PAGE} ({len(built)} chars)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
