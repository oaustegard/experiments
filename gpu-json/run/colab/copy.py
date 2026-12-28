import subprocess, sys, os
CODE = r'''
from playwright.sync_api import sync_playwright
import http.server, threading, functools
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8001), functools.partial(H, directory="/content/gj"))
threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(args=["--no-sandbox", "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-features=Vulkan", "--use-angle=vulkan", "--disable-vulkan-surface"])
    pg = b.new_page(); pg.on("console", lambda m: print(m.text, flush=True)); pg.goto("http://127.0.0.1:8001/run/gpu.html")
    pg.evaluate("""async () => {
      const a = await navigator.gpu.requestAdapter({powerPreference:"high-performance"}); const d = await a.requestDevice({requiredLimits:{maxBufferSize:a.limits.maxBufferSize,maxStorageBufferBindingSize:a.limits.maxStorageBufferBindingSize}});
      console.log(a.info.vendor + " " + a.info.architecture);
      const U = GPUBufferUsage, med = (x) => x.sort((p,q)=>p-q)[x.length>>1];
      for (const mb of [1, 16, 64]) {
        const n = mb * 1048576, src = new Uint8Array(n).fill(49);
        const gpu = d.createBuffer({ size: n, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC });
        const small = d.createBuffer({ size: 16, usage: U.MAP_READ | U.COPY_DST });
        const stage = d.createBuffer({ size: n, usage: U.MAP_WRITE | U.COPY_SRC });
        const back = d.createBuffer({ size: n, usage: U.MAP_READ | U.COPY_DST });
        const done = async (enc) => { enc.copyBufferToBuffer(gpu, 0, small, 0, 16); d.queue.submit([enc.finish()]); await small.mapAsync(1); small.unmap(); };
        const arms = {
          memcpy: async () => { src.slice(); },
          nothing: async () => { await done(d.createCommandEncoder()); },
          writeBuffer: async () => { d.queue.writeBuffer(gpu, 0, src); await done(d.createCommandEncoder()); },
          writeBuffer1M: async () => { for (let o = 0; o < n; o += 1048576) d.queue.writeBuffer(gpu, o, src, o, 1048576); await done(d.createCommandEncoder()); },
          mappedAtCreation: async () => { const s = d.createBuffer({ size: n, usage: U.COPY_SRC, mappedAtCreation: true }); new Uint8Array(s.getMappedRange()).set(src); s.unmap(); const e = d.createCommandEncoder(); e.copyBufferToBuffer(s, 0, gpu, 0, n); await done(e); s.destroy(); },
          pooledStaging: async () => { await stage.mapAsync(2); new Uint8Array(stage.getMappedRange()).set(src); stage.unmap(); const e = d.createCommandEncoder(); e.copyBufferToBuffer(stage, 0, gpu, 0, n); await done(e); },
          readSlice: async () => { const e = d.createCommandEncoder(); e.copyBufferToBuffer(gpu, 0, back, 0, n); d.queue.submit([e.finish()]); await back.mapAsync(1); new Uint8Array(back.getMappedRange()).slice(); back.unmap(); },
          readMapped: async () => { const e = d.createCommandEncoder(); e.copyBufferToBuffer(gpu, 0, back, 0, n); d.queue.submit([e.finish()]); await back.mapAsync(1); new Uint8Array(back.getMappedRange())[5]; back.unmap(); },
        };
        const r = {};
        for (const [k, f] of Object.entries(arms)) { await f(); await f(); const t = []; for (let i = 0; i < 9; i++) { const s = performance.now(); await f(); t.push(performance.now() - s); } r[k] = +med(t).toFixed(2); }
        console.log(mb + " MB " + JSON.stringify(r));
      }
    }""")
'''
open("/content/_c.py","w").write(CODE)
r = subprocess.run([sys.executable, "/content/_c.py"], capture_output=True, text=True, timeout=200, env={**os.environ, "LD_LIBRARY_PATH": "/usr/lib64-nvidia"})
print(r.stdout, r.stderr[-1500:])
