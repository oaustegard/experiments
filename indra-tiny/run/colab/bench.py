"""Runs web/bench_deskew.js on the reference pages in headless Chromium on a Colab VM's NVIDIA GPU (register its
Vulkan driver first: gpu-json/run/colab/setup.py). Expects /content/it/{web,ref}; writes /content/it/bench.json.
It runs in its own process because Playwright's sync API refuses to run inside the notebook's event loop."""
import os, subprocess, sys, textwrap
CODE = textwrap.dedent('''
import functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path("/content/it")
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H.extensions_map = {**H.extensions_map, ".js": "text/javascript"}
(ROOT / "blank.html").write_text("<!doctype html><title>t</title>")
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8000), functools.partial(H, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
sizes = {p.stem: {k: json.loads(p.read_text())[k] for k in ("w", "h")} for p in sorted((ROOT / "ref").glob("*.json"))}
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
        "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface"])
    pg = b.new_page()
    pg.on("console", lambda m: print(m.text, flush=True))
    pg.goto("http://127.0.0.1:8000/blank.html")
    out = pg.evaluate("""async (sizes) => {
      const ad = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
      if (!ad) return { error: "no adapter" };
      const i = ad.info, adapter = [i.vendor, i.architecture, i.device, i.description].join(" ").trim();
      console.log("adapter: " + adapter);
      const { IndraTiny } = await import("/web/tiny.js");
      const { benchDeskew } = await import("/web/bench_deskew.js");
      const ocr = await IndraTiny.load("/web/models/", { log: console.log });
      const pages = {};
      for (const [n, { w, h }] of Object.entries(sizes)) pages[n] = { w, h, data: new Uint8Array(await (await fetch("/ref/" + n + ".u8")).arrayBuffer()) };
      return { adapter, pages: await benchDeskew(ocr, pages, { reps: 5, log: console.log }) };
    }""", sizes)
    out["chrome"] = b.version
    (ROOT / "bench.json").write_text(json.dumps(out, indent=1))
    b.close()
''')
open("/content/it/_bench.py", "w").write(CODE)
p = subprocess.Popen([sys.executable, "/content/it/_bench.py"], env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for line in p.stdout: print(line, end="", flush=True)
print("exit", p.wait())
