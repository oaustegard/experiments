"""Plants one bug at a time in a copy of the page's code and requires run/check.mjs to fail on it. The shaders have their
own planted bugs in webgpu-kit's parity cases; these are in the code around them.
  SAMPLES=DIR DUCKDB_DIST=DIR python3 run/check_red.py ODD_DIR        ODD_DIR: what make_odd.py wrote"""
import re, shutil, subprocess, sys, tempfile
from pathlib import Path
ROOT, ODD = Path(__file__).resolve().parents[1], Path(sys.argv[1]).resolve()
BUGS = [("validity bits read one off", "web/data.js", "const on = src ? (src[(from + i) >> 3] >> ((from + i) & 7))", "const on = src ? (src[(from + i) >> 3] >> ((from + i + 1) & 7))", "odd.arrows"),
        ("validity bits of the last chunk kept", "web/data.js", "else dst[b >> 3] &= ~(1 << (b & 7));", "", "odd.arrow"),
        ("SQL bar edge one unit off", "web/spec.js", "sql: `${s}` };", "sql: `${s + 1n}` };", "odd.csv"),
        ("cpu.js: range includes its end", "web/cpu.js", "v[i] >= hi ?", "v[i] > hi ?", "odd.csv"),
        ("cpu.js: borrow lost in 64-bit subtraction", "web/cpu.js", "- bh - (l < 0 ? 1 : 0)", "- bh", "odd.parquet"),
        ("filter on one text value takes its neighbour", "web/spec.js", "engine.setRange(slot, f.code, f.code + 1)", "engine.setRange(slot, f.code + 1, f.code + 2)", "odd.json"),
        ("row list looks for another text", "web/spec.js", "? [f.label] :", "? [f.label + 'x'] :", "odd.json")]
missed = 0
for i in range(0, len(BUGS), 3):
    jobs = []
    for name, file, old, new, data in BUGS[i:i + 3]:
        d = Path(tempfile.mkdtemp()) / ROOT.name; shutil.copytree(ROOT, d); t = (d / file).read_text(); assert t.count(old) == 1, name
        (d / file).write_text(t.replace(old, new))
        jobs.append((name, d, subprocess.Popen(["node", "run/check.mjs", ODD, data, "--steps", "14", "--seed", "5"], cwd=d, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)))
    for name, d, p in jobs:
        out = p.communicate(timeout=100)[0]; hit = re.search(r"\n     (.*? gpu .*?(?= under)|preview gave .*)", out)
        missed += not hit; print("caught" if hit else "MISSED", name, "|", hit[1] if hit else out[-200:], flush=True); shutil.rmtree(d.parent)
sys.exit(missed)
