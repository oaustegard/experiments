"""Runs run/bench.js in headless Chromium on this machine's GPU. Expects /content/cf/{web,run}; writes /content/cf/bench.json.
The browser runs in its own process, so this also works as a notebook cell, where Playwright's sync API refuses to."""
import os, subprocess, sys, textwrap
CODE = textwrap.dedent('''
import functools, http.server, json, os, subprocess, threading, time
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H.extensions_map = {**H.extensions_map, ".js": "text/javascript"}
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8000), functools.partial(H, directory="/content/cf"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
clocks = []                                                 # the GPU slows its clock down when it has little to do
def watch():
    q = subprocess.Popen(["nvidia-smi", "--query-gpu=clocks.sm,clocks.mem,pstate", "--format=csv,noheader,nounits", "-lms", "200"], stdout=subprocess.PIPE, text=True)
    for line in q.stdout: clocks.append([int(time.time() * 1000), *line.strip().split(", ")])
threading.Thread(target=watch, daemon=True).start()
def beat():                                                 # Colab's ssh drops after 5 minutes without output
    while True: time.sleep(60); print(json.dumps({"beat": int(time.time() * 1000), "freeMB": int(open("/proc/meminfo").read().split("MemAvailable:")[1].split()[0]) // 1024}), flush=True)
threading.Thread(target=beat, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
        "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface"])
    pg = b.new_page()
    pg.on("console", lambda m: print(m.text, flush=True))
    pg.goto("http://localhost:8000/run/")            # any page will do; the port is one the sample files' CORS rule allows
    out = pg.evaluate("""async () => (await import("/run/bench.js")).bench({ onRow: (r) => console.log(JSON.stringify(r)), ...OPTS })""".replace("OPTS", os.environ.get("BENCH", "{}")))
    out["chrome"] = b.version; out["clocks"] = clocks
    json.dump(out, open("/content/cf/bench.json", "w"), indent=1)
    print(out["adapter"], out["cores"], "cores", out["errors"])
    b.close()
''')
open("/content/cf/_bench.py", "w").write(CODE)
p = subprocess.Popen([sys.executable, "/content/cf/_bench.py"], env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for line in p.stdout: print(line, end="", flush=True)
sys.exit(p.wait())
