"""On a Colab GPU VM: drives the real page with headless Chromium on the NVIDIA GPU. /content/ats/jobs.json holds
[name, {w, h, dpr, phone}, query, [step, ...]]; a step is click:TEXT, wait:SECONDS, js:CODE, state or a picture's name."""
import os, subprocess, sys, textwrap
CODE = textwrap.dedent('''
import functools, http.server, json, os, threading, time
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H.extensions_map = {**H.extensions_map, ".js": "text/javascript"}
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8000), functools.partial(H, directory="/content/ats/web")); threading.Thread(target=srv.serve_forever, daemon=True).start()
os.makedirs("/content/ats/out", exist_ok=True)
STATE = """() => { const s = window.__stops, v = s.view, q = (x) => x && [x.id, x.w, x.h, Math.round(v.quality(x))]; return { t: s.timeline && +(s.ctx.currentTime - s.timeline.zero).toFixed(1), energy: s.energy.map((x) => +x.toFixed(2)), cur: q(v.cur), slots: v.slots.map(q), level: +s.organ.level.toFixed(3), rate: Math.round(v.rate), rows: v.rows, ms: +(v.lastMs || 0).toFixed(1) } }"""
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface", "--autoplay-policy=no-user-gesture-required"])
    for name, o, q, steps in json.load(open("/content/ats/jobs.json")):
        cx = b.new_context(viewport={"width": o.get("w", 1280), "height": o.get("h", 800)}, device_scale_factor=o.get("dpr", 1), is_mobile=bool(o.get("phone")), has_touch=bool(o.get("phone"))); pg = cx.new_page()
        pg.on("console", lambda m: None if "ERR_" in m.text or "Failed to load" in m.text else print("  ", m.text[:500], flush=True)); pg.on("pageerror", lambda e: print("ERR", str(e)[:400], flush=True)); pg.route("**/relay.js", lambda r: r.abort())
        try:
            t = time.time(); pg.goto("http://127.0.0.1:8000/index.html?debug=1&" + q); pg.wait_for_function("window.__stops", timeout=60000); print(name, "ready", round(time.time() - t, 1), flush=True)
            for s in steps:
                if s.startswith("wait:"): pg.wait_for_timeout(1000 * float(s[5:]))
                elif s.startswith("click:"): pg.get_by_role("button", name=s[6:]).first.click()
                elif s.startswith("js:"): print("  js", pg.evaluate(s[3:]), flush=True)
                elif s == "state": print("  ", json.dumps(pg.evaluate(STATE)), flush=True)
                else: pg.screenshot(path=f"/content/ats/out/{name}-{s}.png"); print("  ", s, json.dumps(pg.evaluate(STATE)), flush=True)
        except Exception as e: print(name, "FAILED", str(e)[:400], flush=True)
        cx.close()
    b.close()
''')
open("/content/ats/_p.py", "w").write(CODE)
p = subprocess.Popen([sys.executable, "/content/ats/_p.py"], env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for line in p.stdout: print(line, end="", flush=True)
print("exit", p.wait()); subprocess.run("cd /content/ats && tar czf out.tgz out && rm -rf out", shell=True)
