"""Pool results/scores.json over documents and repeats and print the tables."""
import json
from pathlib import Path

res = json.loads((Path(__file__).parent / "results" / "scores.json").read_text())
keys = ("meaning_right", "meaning_gold", "meaning_wrong_or_extra", "rules_right", "rules_gold", "clash_found", "clash_gold",
        "clash_out", "cited_found", "cited_out", "fixed", "broke", "calls", "cost")
print(f"{len(res)} runs (document x repeat); spent ${sum(r['spent'] for r in res):.2f}\n")
for v in ("as written", "adjusted"):
    print(f"## Gold {v}\n")
    print("arm | rules right | meanings right | wrong or extra | clashes found | false clashes | cited-link only found/false | fixed/broke | calls | $")
    for arm in res[0][v]["arms"]:
        t = {k: sum(r[v]["arms"][arm][k] for r in res) for k in keys}
        print(f"{arm} | {t['rules_right']}/{t['rules_gold']} | {t['meaning_right']}/{t['meaning_gold']} | {t['meaning_wrong_or_extra']} | "
              f"{t['clash_found']}/{t['clash_gold']} | {t['clash_out'] - t['clash_found']} | "
              f"{t['cited_found']}/{t['cited_out'] - t['cited_found']} | {t['fixed']}/{t['broke']} | {t['calls']} | {t['cost']:.2f}")
    print("\ndetector | wrong sentences caught | flags that were right")
    for name in res[0][v]["detect"]:
        t = {k: sum(r[v]["detect"][name][k] for r in res) for k in ("flagged", "wrong", "hit")}
        print(f"{name} | {t['hit']}/{t['wrong']} | {t['hit']}/{t['flagged']}")
    print()
