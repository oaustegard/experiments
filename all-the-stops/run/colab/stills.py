"""On a Colab GPU VM: renders the stills listed in /content/ats/jobs.json ([name, query]) with headless Chromium on the
NVIDIA GPU and writes PNGs to /content/ats/out. Runs in its own process, as Playwright's sync API needs no event loop."""
import os, subprocess, sys, textwrap
CODE = textwrap.dedent('''
import base64, functools, http.server, json, os, threading, time, urllib.parse
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H.extensions_map = {**H.extensions_map, ".js": "text/javascript"}
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8000), functools.partial(H, directory="/content/ats")); threading.Thread(target=srv.serve_forever, daemon=True).start()
os.makedirs("/content/ats/out", exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface"])
    for name, q in json.load(open("/content/ats/jobs.json")):
        pg = b.new_page(); t = time.time()
        pg.on("console", lambda m: print("  ", m.text[:500], flush=True)); pg.on("pageerror", lambda e: print("ERR", str(e)[:400], flush=True))
        try:
            pg.goto("http://127.0.0.1:8000/run/still.html?" + q); pg.wait_for_function("window.done===true", timeout=60000)
            open(f"/content/ats/out/{name}.png", "wb").write(base64.b64decode(pg.evaluate("grab()").split(",")[1])); print(name, round(time.time() - t, 1), "s", flush=True)
        except Exception as e: print(name, "FAILED", str(e)[:300], flush=True)
        pg.close()
    b.close()
''')
open("/content/ats/_s.py", "w").write(CODE)
p = subprocess.Popen([sys.executable, "/content/ats/_s.py"], env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for line in p.stdout: print(line, end="", flush=True)
print("exit", p.wait()); subprocess.run("cd /content/ats && tar czf out.tgz out && rm -rf out", shell=True)
