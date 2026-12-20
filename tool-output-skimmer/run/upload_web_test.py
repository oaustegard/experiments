"""Upload the skimmer web pack and its JS modules to R2 under a versioned prefix, for the GPU bridge test.

    python3 -I run/upload_web_test.py --version v1 [--pack out/web/skimmer-17m]

Layout matches the relative imports: code/skimmer.js -> ./engine.js -> ./webgpu-kit/runtime.js, and
code/webgpu-kit/kernels.js -> ./runtime.js. The bucket's CORS rule allows experiments.austegard.com, so a job
running on that origin can import these as ES modules. Writes under models/tool-output-skimmer/web-test-<version>/.
"""
import argparse, sys
from pathlib import Path
sys.path.insert(0, "/home/user/claude-workspace/scripts")
import embstore

ap = argparse.ArgumentParser()
ap.add_argument("--version", required=True)
ap.add_argument("--pack", default="out/web/skimmer-17m")
a = ap.parse_args()
pack, web = Path(a.pack), Path("web")
base = f"models/tool-output-skimmer/web-test-{a.version}/"
files = [
    (pack / "weights.bin", "data/weights.bin", "application/octet-stream"),
    (pack / "manifest.json", "data/manifest.json", "application/json; charset=utf-8"),
    (pack / "tokenizer.json", "data/tokenizer.json", "application/json; charset=utf-8"),
    (pack / "fixtures.json", "data/fixtures.json", "application/json; charset=utf-8"),
    (web / "engine.js", "code/engine.js", "text/javascript; charset=utf-8"),
    (web / "skimmer.js", "code/skimmer.js", "text/javascript; charset=utf-8"),
    (web / "webgpu-kit" / "runtime.js", "code/webgpu-kit/runtime.js", "text/javascript; charset=utf-8"),
    (web / "webgpu-kit" / "kernels.js", "code/webgpu-kit/kernels.js", "text/javascript; charset=utf-8"),
]
for src, dst, ct in files:
    embstore._put(base + dst, src, ct)
    print("put", base + dst, src.stat().st_size, "bytes")
print("base", f"https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/{base}")
