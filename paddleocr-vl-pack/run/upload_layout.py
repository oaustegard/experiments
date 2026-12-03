"""Upload the PP-DocLayoutV4 ONNX the page uses (run/layout_onnx_webgpu.py output) to R2, gzip-encoded.

    python3 run/upload_layout.py [out/layout_ort/layout4_webgpu.onnx] [KEY_NAME]
    python3 run/upload_layout.py out/layout_q/int8.onnx pp-doclayoutv4-int8.onnx   # run/layout_quant.py --mode real
"""
import gzip
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
src = Path(sys.argv[1] if len(sys.argv) > 1 else HERE.parent / "out" / "layout_ort" / "layout4_webgpu.onnx")
key = "models/paddleocr-vl-pack/layout/" + (sys.argv[2] if len(sys.argv) > 2 else "pp-doclayoutv4.onnx")
gz = src.with_suffix(".onnx.gz")
with open(src, "rb") as f, gzip.open(gz, "wb", compresslevel=9) as g:
    g.write(f.read())
print(src.stat().st_size, "->", gz.stat().st_size)
src_text = (HERE / "shard.py").read_text()
ns = {}
exec(src_text.split("\nap = argparse")[0], ns)   # the put() helper only
ns["put"](gz, key, "application/octet-stream", "gzip")
print(ns["PUBLIC"] + "/" + key)
