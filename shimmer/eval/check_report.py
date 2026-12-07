"""VERIFY: every results/*.json parses, and every number in a RESULTS.md table data cell (not the label column or header) appears in one."""
import glob
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
nums = set()


def walk(o):
    if isinstance(o, bool) or o is None or isinstance(o, str):
        return
    if isinstance(o, (int, float)):
        nums.add(round(float(o), 4))
    elif isinstance(o, dict):
        for v in o.values():
            walk(v)
    elif isinstance(o, list):
        for v in o:
            walk(v)


files = sorted(glob.glob(str(HERE / "results" / "*.json")))
for fn in files:
    walk(json.load(open(fn)))
print(len(files), "json files parse;", len(nums), "distinct numbers")
NUM = re.compile(r"[+-]?\d+(?:\.\d+)?")
bad, checked = [], 0
lines = (HERE / "RESULTS.md").read_text().splitlines()
in_table_header = False
for i, line in enumerate(lines):
    if not line.startswith("|") or set(line.replace("|", "").strip()) <= set("-: "):
        continue
    if i + 1 < len(lines) and set(lines[i + 1].replace("|", "").strip()) <= set("-: ") and lines[i + 1].startswith("|"):
        continue  # header row
    cells = [c.strip() for c in line.strip("|").split("|")]
    for c in cells[1:]:
        for tok in NUM.findall(c):
            checked += 1
            if round(float(tok), 4) not in nums:
                bad.append((i + 1, tok, c[:60]))
print("table numbers checked:", checked, "missing:", len(bad))
for b in bad:
    print("  MISSING", b)
prose = []
for i, line in enumerate(lines):
    if line.startswith("|") or line.startswith("#"):
        continue
    for tok in re.findall(r"(?<![\w.])\d+\.\d{3,4}(?![\w.])", line):
        if round(float(tok), 4) not in nums:
            prose.append((i + 1, tok))
print("prose 3-4 decimal numbers not in json:", prose)
print("lines in RESULTS.md:", len(lines))
sys.exit(1 if bad or len(lines) > 120 else 0)
