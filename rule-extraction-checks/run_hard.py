"""The second experiment: harder documents, known rules frozen before any method is compared.

    python3 run_hard.py --model MODEL --pilot 1   # three extractions per document, to check the known rules
    python3 run_hard.py --model MODEL             # every method, two repeats
"""
import argparse
import collections
import json
from concurrent.futures import ProcessPoolExecutor

import gold_hard
import make
import rules
import run

OUT = run.HERE / "results" / "hard"


class Hard(run.Unit):
    common, prefix, narrow = make.COMMON_HARD, "hard/", False
    review_head = run.REVIEW + "Links between actions are not under review.\n"

    def finish(self, out, arms, detect):
        wrong0 = {k[0] for k in rules.judge(self.doc, arms["single extraction"][0], True)[1]}
        out["arms"], out["detect"] = {}, {}
        for arm, (rs, links, calls) in arms.items():
            wrong = {k[0] for k in rules.judge(self.doc, rs, True)[1]}
            out["arms"][arm] = dict(rules.score_hard(self.doc, rs, links, self.doc.gold_links),
                                    fixed=len(wrong0 - wrong), broke=len(wrong - wrong0), calls=len(calls),
                                    cost=round(sum(self.calls[c]["cost"] for c in calls), 4))
        for name, flags in detect.items():
            out["detect"][name] = dict(flagged=len(flags), wrong=len(wrong0), hit=len(flags & wrong0),
                                       caught=sorted(flags & wrong0))
        out["wrong_sentences"] = sorted(wrong0)
        return out


def run_unit(unit):
    key, rep, model, label = unit
    u = Hard(key, rep, model)
    u.prefix = f"{label}/"
    return u.run()


def report(label):
    res = json.loads((OUT / f"scores_{label}.json").read_text())
    total = lambda arm, k: sum(r["arms"][arm][k] for r in res)
    print(f"## {label}: {len(res)} runs, spent ${sum(r['spent'] for r in res):.2f}\n")
    print("method | meanings right | wrong or extra | clashes found | false clashes | cited-link only found/false | sentences fixed/broken | $")
    for arm in res[0]["arms"]:
        print(f"{arm} | {total(arm, 'meaning_right')}/{total(arm, 'meaning_gold')} | {total(arm, 'meaning_wrong_or_extra')} | "
              f"{total(arm, 'clash_found')}/{total(arm, 'clash_gold')} | {total(arm, 'clash_false')} | "
              f"{total(arm, 'cited_found')}/{total(arm, 'cited_false')} | {total(arm, 'fixed')}/{total(arm, 'broke')} | {total(arm, 'cost'):.2f}")
    print("\ndetector | wrong sentences caught | flags that were right")
    for name in res[0]["detect"]:
        t = {k: sum(r["detect"][name][k] for r in res) for k in ("flagged", "wrong", "hit")}
        print(f"{name} | {t['hit']}/{t['wrong']} | {t['hit']}/{t['flagged']}")
    distinct = {(r["doc"], s) for r in res for s in r["wrong_sentences"]}
    print(f"\ndistinct wrong sentences across repeats: {len(distinct)}; caught at least once: " + ", ".join(
        f"{n} {len({(r['doc'], s) for r in res for s in r['detect'][n]['caught']})}" for n in res[0]["detect"]))
    rows = sum(len(rules.Doc(r["doc"]).sentences) for r in res)
    print(f"sentences processed: {rows}")
    print("\nsingle extraction, wrong or extra meanings per run: " +
          ", ".join(f"{r['doc']} r{r['rep']} {r['arms']['single extraction']['meaning_wrong_or_extra']}" for r in res))


def extract(unit):
    key, n, model = unit  # n above 3 is a second trial round, after the first changes to the known rules
    u = Hard(key, 0, model)
    rs, links = u.read(f"pilot{n}", u.ask(f"pilot{n}", u.base()))
    return key, n, u.calls[f"pilot{n}"], u.bad


def pilot(model, first):
    with ProcessPoolExecutor(6) as pool:
        got = list(pool.map(extract, [(k, n, model) for k in gold_hard.DOCS for n in (first, first + 1, first + 2)]))
    print(f"spent ${sum(g[2]['cost'] for g in got):.2f}")
    for key in gold_hard.DOCS:
        d, seen, links = rules.Doc(key), collections.defaultdict(list), collections.Counter()
        print(f"\n===== {key}")
        for _, n, rec, bad in (g for g in got if g[0] == key):
            rs, ls, _ = d.parse(rec["text"])
            right, wrong, gold = rules.judge(d, rs)
            sc = rules.score_hard(d, rs, ls, d.gold_links)
            print(f"extraction {n}: meanings right {len(right)}/{len(gold)}, wrong or extra {len(wrong)}, clashes "
                  f"{sc['clash_found']}/{sc['clash_gold']}, false {sc['clash_false']}, unreadable {sum(bad.values())}")
            links.update({(a, b) for a, b, _ in ls})
            for sid, *k in rules.judge(d, rs, True)[1]:
                seen[sid, *k].append(" + ".join(f"[{r['when']}]/[{r['unless']}]" for r in rs if [r["sid"], r["force"], r["action"]] == [sid, *k]) or "absent")
        for (sid, force, action), answers in sorted(seen.items(), key=lambda kv: (int(kv[0][0][1:]), kv[0][1:])):
            want = " + ".join(f"[{r['when']}]/[{r['unless']}]" for r in d.gold_rules + d.optional if (r["sid"], r["force"], r["action"]) == (sid, force, action)) or "none"
            print(f"{sid} {force} {action} ({len(answers)}/3) gold {want} | got {collections.Counter(answers).most_common()}")
        print("links asserted:", sorted(links.items(), key=lambda kv: -kv[1]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--reps", type=int, default=2)
    ap.add_argument("--label", default="hard", help="names the saved replies and the score file")
    ap.add_argument("--pilot", type=int, metavar="FIRST", help="number of the first of three trial extractions")
    a = ap.parse_args()
    if a.pilot:
        return pilot(a.model, a.pilot)
    with ProcessPoolExecutor(6) as pool:
        results = list(pool.map(run_unit, [(k, r, a.model, a.label) for r in range(1, a.reps + 1) for k in gold_hard.DOCS]))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"scores_{a.label}.json").write_text(json.dumps(results, indent=1))
    report(a.label)


if __name__ == "__main__":
    main()
