"""Table of error rate per scheme with the paired-bootstrap difference against f32.

Columns: raw and entropy size (MB, 1e6 bytes), then for each pool (English = LibriSpeech clean +
other; FLEURS-en; FLEURS-13 = the 13 non-English FLEURS languages pooled, CER for zh/ja/ko) the
rate and the change against f32 in percentage points with its 95% paired-bootstrap interval, and
the macro-average (mean of the 13 per-language rates) change for FLEURS-13. Intervals that exclude
zero are marked *.

usage: table.py [--dir results/sweep] [--prefix pilot-] [--schemes 'a;b;c'] [--per-lang]
Writes results/table[-<prefix>].json next to the sweep directory.
"""
import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from bootstrap import FLEURS_SETS, POOLS, SWEEP, have, load_dir, paired_ci, pool_sets, rate  # noqa: E402

COLS = [("English", "English"), ("FLEURS-en", "FLEURS-en"), ("FLEURS-13", "FLEURS-13")]


def fmt(d, lo, hi):
    star = "*" if lo > 0 or hi < 0 else " "
    return f"{d * 100:+6.2f} [{lo * 100:+6.2f},{hi * 100:+6.2f}]{star}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(SWEEP))
    ap.add_argument("--prefix", default="")
    ap.add_argument("--schemes", default=None)
    ap.add_argument("--baseline", default="f32")
    ap.add_argument("--per-lang", action="store_true")
    ap.add_argument("--resamples", type=int, default=10000)
    a = ap.parse_args()
    recs = load_dir(a.dir, a.prefix)
    if a.baseline not in recs:
        raise SystemExit(f"no baseline {a.baseline!r} among {sorted(recs)}")
    base = recs[a.baseline]
    order = a.schemes.split(";") if a.schemes else [a.baseline] + sorted(
        (s for s in recs if s != a.baseline), key=lambda s: -recs[s]["quant"]["raw"])
    w = max(len(s) for s in order)
    head = f"{'scheme':{w}s} {'raw MB':>8s} {'ent MB':>8s}"
    for label, _ in COLS:
        head += f" | {label:>9s} {'change vs ' + a.baseline + ' (pts) [95% CI]':^26s}"
    head += " | F13 macro change"
    print(head)
    rows = []
    for s in order:
        r = recs[s]
        row = {"scheme": s, "raw_mb": round(r["quant"]["raw"] / 1e6, 1), "entropy_mb": round(r["quant"]["entropy"] / 1e6, 1)}
        line = f"{s:{w}s} {row['raw_mb']:8.1f} {row['entropy_mb']:8.1f}"
        for label, pool in COLS + [("macro", "FLEURS-13-macro")]:
            sets, macro = pool_sets(pool)
            if not (have(r, sets) and have(base, sets)):
                cell = f" | {'-':>9s} {'-':^26s}" if label != "macro" else " | -"
            else:
                ra, rb, d, lo, hi = paired_ci(r, base, pool, a.resamples)
                row[pool] = {"rate": round(100 * ra, 3), "base_rate": round(100 * rb, 3), "diff": round(100 * d, 3),
                             "ci": [round(100 * lo, 3), round(100 * hi, 3)], "n": sum(len(r["sets"][x]["ids"]) for x in sets)}
                cell = f" | {ra * 100:8.2f}% {fmt(d, lo, hi):^26s}" if label != "macro" else f" | {fmt(d, lo, hi)}"
            line += cell
        rows.append(row)
        print(line)
    if a.per_lang:
        sets = [x for x in ["ls-clean", "ls-other"] + FLEURS_SETS if x in base["sets"]]
        print(f"\nper set: {a.baseline} rate (%), other rows change in points (WER; CER for zh, ja, ko)")
        print(f"{'scheme':{w}s} " + " ".join(f"{x.replace('fleurs-', 'f-')[:11]:>11s}" for x in sets))
        for s in order:
            r = recs[s]
            cells = []
            for x in sets:
                if x not in r["sets"]:
                    cells.append(f"{'-':>11s}")
                elif s == a.baseline:
                    cells.append(f"{r['sets'][x]['wer'] * 100:11.2f}")
                else:
                    cells.append(f"{(r['sets'][x]['wer'] - base['sets'][x]['wer']) * 100:+11.2f}")
            print(f"{s:{w}s} " + " ".join(cells))
    n_by_set = {x: len(base["sets"][x]["ids"]) for x in base["sets"]}
    out = Path(a.dir).parent / (f"table-{a.prefix.rstrip('-')}.json" if a.prefix else "table.json")
    out.write_text(json.dumps({"baseline": a.baseline, "n_by_set": n_by_set, "pools": {k: v[0] for k, v in POOLS.items()},
                               "rows": rows}, indent=1))
    print(f"\nwrote {out}")


if __name__ == "__main__":
    main()
