"""List the sentences that independent first extractions most often get differently from the gold."""
import collections
import json

import gold
import rules

for k in gold.DOCS:
    d, c, ex = rules.Doc(k), collections.Counter(), collections.defaultdict(collections.Counter)
    for rep in (1, 2, 3):
        for n in ("e1", "e2", "e3"):
            rs = d.parse(json.load(open(f"results/raw/{k}/r{rep}/{n}.json"))["text"])[0]
            for s in rules.wrong_sentences(d, rs):
                c[s] += 1
                ex[s][" + ".join(sorted(f"{r['force']} {r['action']} [{r['when']}]/[{r['unless']}]" for r in rs if r["sid"] == s)) or "none"] += 1
    print("\n==", k)
    for s, n in c.most_common():
        print(f"{s} {n}/9 ({d.trap[s]}) {d.sentences[s]}\n   gold: " + (" + ".join(
            f"{r['force']} {r['action']} [{r['when']}]/[{r['unless']}]" for r in d.gold_rules if r["sid"] == s) or "none"))
        for a, m in ex[s].most_common(2):
            print(f"   {m}x {a}")
