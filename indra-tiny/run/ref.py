"""Reference output of indra-ocr 1.3.1 --variant tiny for parity tests: per page, the 8-bit gray
input (raw .u8 + JSON header) and the Page (lines, markdown, blocks, rotation, skew)."""
import json
import sys
import time
from pathlib import Path

import cv2
import numpy as np
from indra_ocr import native
from indra_ocr.pipeline import OrtOCR

print("native:", native.lib is not None, file=sys.stderr)
models, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
ocr = OrtOCR(models, threads=1)
for p in sys.argv[3:]:
    p = Path(p)
    gray = cv2.imread(str(p), cv2.IMREAD_GRAYSCALE)
    name = p.stem
    (out / f"{name}.u8").write_bytes(np.ascontiguousarray(gray).tobytes())
    t0 = time.perf_counter()
    page = ocr(gray)
    ms = 1000 * (time.perf_counter() - t0)
    d = {"w": gray.shape[1], "h": gray.shape[0], "ms": ms,
         "lines": [{"box": l.box, "text": l.text, "conf": l.conf} for l in page.lines],
         "markdown": page.markdown, "blocks": page.blocks, "rotation": page.rotation,
         "skew": page.skew, "vertical": page.vertical}
    (out / f"{name}.json").write_text(json.dumps(d, ensure_ascii=False, indent=1))
    print(f"{name}: {gray.shape} {len(page.lines)} lines rot={page.rotation} skew={page.skew} {ms:.0f} ms", file=sys.stderr)
