"""Runs web/bench.js, or run/checks.js when args.json has "check", in headless Chromium on this machine's GPU.
Expects /content/gj/{web,run,data}; writes /content/gj/bench.json.
It runs in its own process because Playwright's sync API refuses to run inside the notebook's event loop."""
import os, subprocess, sys, textwrap
CODE = textwrap.dedent('''
import functools, http.server, json, threading
from playwright.sync_api import sync_playwright
ARGS = json.loads(open("/content/gj/args.json").read())
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H.extensions_map = {**H.extensions_map, ".js": "text/javascript"}
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8000), functools.partial(H, directory="/content/gj"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist",
        "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface", "--disable-dawn-features=timestamp_quantization"])
    pg = b.new_page()
    pg.on("console", lambda m: print(m.text, flush=True))
    pg.goto("http://127.0.0.1:8000/run/gpu.html")
    out = pg.evaluate("""async (o) => {
      if (o.check) return (await import("/run/checks.js")).runChecks(o.check);
      const ad = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
      if (!ad) return { error: "no adapter" };
      const i = ad.info, adapter = [i.vendor, i.architecture, i.device, i.description].join(" ").trim();
      console.log("adapter: " + adapter + ", max binding " + ad.limits.maxStorageBufferBindingSize);
      const { GpuJson, deviceDescriptor } = await import("/web/gpujson.js");
      const { bench } = await import("/web/bench.js");
      const dev = await ad.requestDevice(deviceDescriptor(ad));
      dev.addEventListener("uncapturederror", (e) => console.log("GPU error: " + e.error.message));
      const files = {};
      for (const n of o.files) files[n] = new Uint8Array(await (await fetch("/data/" + n)).arrayBuffer());
      const rows = await bench(await GpuJson.create(dev), { ...o, files, onRow: (r) => console.log(JSON.stringify(r, (k, v) => typeof v === "number" ? +v.toFixed(3) : v)) });
      return { adapter, rows };
    }""", ARGS)
    out["chrome"] = b.version
    json.dump(out, open("/content/gj/bench.json", "w"), indent=1)
    b.close()
''')
open("/content/gj/_bench.py", "w").write(CODE)
p = subprocess.Popen([sys.executable, "/content/gj/_bench.py"], env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"}, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
for line in p.stdout: print(line, end="", flush=True)
print("exit", p.wait())
