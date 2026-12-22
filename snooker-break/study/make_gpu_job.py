"""Join the page's GPU engine and a job body into one script for the GPU Bridge: make_gpu_job.py gpu_search.job.js > job.js

The bridge runs a single script with no imports, so the three engine modules are inlined and one name that two of them use is changed."""
import os
import re
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
site = Path(os.environ.get("SITE", here.parents[2] / "oaustegard.github.io")) / "fun-and-games" / "snooker-break"
parts = []
for name in ("engine.js", "judge.js", "gpu-engine.js"):
    s = (site / name).read_text()
    s = re.sub(r"^import .*?;\s*$", "", s, flags=re.M)
    s = re.sub(r"^export (?=(const|function|class|async))", "", s, flags=re.M)
    if name == "judge.js":
        s = s.replace("const erf", "const erfJ").replace("erf(w /", "erfJ(w /")
    parts.append(s)
src = "\n".join(parts).replace("const f = (v) =>", "const f_ = (v) =>").replace("${f(", "${f_(").replace("a.map(f)", "a.map(f_)")
sys.stdout.write(src + "\n" + (here / sys.argv[1]).read_text())
