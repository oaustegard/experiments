"""Print results/bench.jsonl as one table per dataset, smallest first."""
import json
import sys
from pathlib import Path

rows = [json.loads(line) for line in open(Path(__file__).resolve().parent / "results/bench.jsonl")]
for name in sys.argv[1:] or dict.fromkeys(r["data"] for r in rows):
    print(f"\n{name}\n{'codec':32s}{'own':>7s}{'total':>8s}{'recall@10':>11s}{'in top 50':>11s}{'nDCG@10':>9s}")
    for r in sorted((r for r in rows if r["data"] == name), key=lambda r: r["total"]):
        print(f"{r['codec']:32s}{r['bytes']:7.0f}{r['total']:8.1f}{r['recall10']:11.3f}{r['true10_in_50']:11.4f}{r.get('ndcg10', float('nan')):9.4f}")
