"""Build the single-file tool page: tracer internals + scene.js + page.html + sample.

    python3 web/bundle.py   ->  web/index.html

The tracer internals are sliced from svg-in-browser/web/trace.js (everything
from the WGSL shader up to its layered entry point), so a fix there flows in
on the next bundle. The page must stay one self-contained file, which is what
austegard.com tool pages require.
"""

import base64
import hashlib
import io
import json
import time
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
TRACE = HERE.parents[1] / "svg-in-browser/web/trace.js"


def main():
    trace = TRACE.read_text()
    core = trace[trace.index("const KMEANS_WGSL"):trace.index("const DEFAULT_LEVELS")]
    scene = (HERE / "scene.js").read_text().replace("export async function", "async function")
    tile = (HERE / "tile.js").read_text().replace("export async function", "async function").replace("export function", "function")
    im = Image.open(HERE.parent / "src/starry_night.jpg").convert("RGB")
    im.thumbnail((900, 900))
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)
    sample = "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode()
    page = (HERE / "page.html").read_text()
    page = page.replace("/*CODE*/", "// --- tracer internals, from svg-in-browser/web/trace.js ---\n" + core + "\n" + scene + "\n// --- tile.js: Web Tile (.tile) writer ---\n" + tile)
    page = page.replace("/*SAMPLE*/", sample)
    # BUILD names this exact page; index.build.json next to it lets a cached copy reload itself.
    build = time.strftime("%Y-%m-%d-") + hashlib.sha1(page.encode()).hexdigest()[:8]
    page = page.replace("/*BUILD*/", build)
    out = HERE / "index.html"
    out.write_text(page)
    (HERE / "index.build.json").write_text(json.dumps({"build": build}) + "\n")
    print(f"{out}: {len(page):,} B, build {build}")


if __name__ == "__main__":
    sys.exit(main())
