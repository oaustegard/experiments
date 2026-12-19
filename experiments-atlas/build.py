"""Build web/index.html from tpl.html and data.json, and the link-preview card's data.

Fills the __DATA__, __N__, __NC__, __SPAN__ and __ASOF__ placeholders, writes og/src/experiments-atlas/data.js
for the card, and lists any experiment directory that data.json is missing (git ls-tree, so it works in a
sparse clone)."""
import json
import subprocess
from datetime import date
from pathlib import Path

here = Path(__file__).resolve().parent
repo = here.parent
data = json.loads((here / "data.json").read_text())
clusters = list(dict.fromkeys(e["c"] for e in data))
days = sorted(e["d"] for e in data)
d0, d1 = (date.fromisoformat(x) for x in (days[0], days[-1]))
span = f"{d0:%B} to {d1:%B %Y}" if d0.year == d1.year else f"{d0:%B %Y} to {d1:%B %Y}"
out = (
    (here / "tpl.html").read_text()
    .replace("__DATA__", json.dumps(data, ensure_ascii=False))
    .replace("__NC__", str(len(clusters)))
    .replace("__N__", str(len(data)))
    .replace("__SPAN__", span)
    .replace("__ASOF__", days[-1])
)
(here / "web" / "index.html").write_text(out)
print(f"{len(data)} experiments in {len(clusters)} clusters -> web/index.html")

card = repo / "og" / "src" / "experiments-atlas"
if card.is_dir():
    summary = {"clusters": clusters, "leaves": [[clusters.index(e["c"]), e["d"]] for e in data]}
    (card / "data.js").write_text("const ATLAS=" + json.dumps(summary, separators=(",", ":")) + ";\n")
    print(f"card data -> {(card / 'data.js').relative_to(repo)}")

try:
    tree = subprocess.check_output(["git", "-C", str(repo), "ls-tree", "-d", "--name-only", "HEAD"], text=True)
except (OSError, subprocess.CalledProcessError):
    tree = None
if tree is None:
    print("could not list the repo's directories; missing experiments not checked")
else:
    have = {e["id"] for e in data}
    missing = [d for d in tree.split() if not d.startswith((".", "_")) and d != "og" and d not in have]
    if missing:
        print(f"{len(missing)} experiment directories not in data.json: {' '.join(missing)}")
