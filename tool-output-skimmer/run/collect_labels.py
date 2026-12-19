"""Turn gemini_label result files into a per-line label file.

    python3 run/collect_labels.py DATA.jsonl.gz DIR... --out labels.jsonl [--ids IDS.txt]
Binary vector per output ('needed'), out-of-range line numbers dropped, blank lines forced to 0.
"""
import argparse, json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import load

ap = argparse.ArgumentParser(); ap.add_argument("data"); ap.add_argument("dirs", nargs="+")
ap.add_argument("--out", required=True); ap.add_argument("--ids")
a = ap.parse_args()
S = {s["id"]: s for s in load(a.data)}
keep = set(Path(a.ids).read_text().split()) if a.ids else None
n = 0
with open(a.out, "w") as f:
    for d in a.dirs:
        for p in sorted(Path(d, "results").glob("*.json")):
            r = json.loads(p.read_text())
            i = r["id"]
            if i not in S or (keep and i not in keep):
                continue
            L = S[i]["lines"]; y = [0] * len(L)
            for k in r["needed"]:
                if 1 <= k <= len(L) and L[k - 1].strip():
                    y[k - 1] = 1
            f.write(json.dumps({"id": i, "needed": y}) + "\n"); n += 1
print(n, "->", a.out)
