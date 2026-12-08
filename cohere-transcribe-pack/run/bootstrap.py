"""Paired bootstrap of the error-rate difference between two schemes, pooled over sets.

Reads results/sweep/<scheme>.json written by sweep.py. Utterances are resampled with replacement,
the same indices for both schemes (so the shared difficulty of an utterance cancels), 10,000
resamples, seed 0. The statistic is pooled errors / pooled reference units over the pool, where a
unit is a word, or a character for zh, ja, ko; a pool that mixes both (FLEURS-13) is therefore
unit-weighted. "FLEURS-13 macro" is the mean of the 13 per-language rates instead, resampled
within each language.

Pools: English = ls-clean + ls-other; FLEURS-en = fleurs-en_us; FLEURS-13 = the other 13 FLEURS
sets; or any comma-separated list of set names.

usage: bootstrap.py SCHEME_A [SCHEME_B=f32] [--pool English|FLEURS-en|FLEURS-13|FLEURS-13-macro|SET,SET]
                    [--prefix pilot-] [--dir results/sweep] [--resamples 10000]
Prints A - B in percentage points with a 95% percentile interval.
"""
import argparse
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
SWEEP = HERE.parent / "results" / "sweep"
FLEURS_SETS = ["fleurs-ar_eg", "fleurs-de_de", "fleurs-el_gr", "fleurs-en_us", "fleurs-es_419", "fleurs-fr_fr",
               "fleurs-it_it", "fleurs-ja_jp", "fleurs-ko_kr", "fleurs-nl_nl", "fleurs-pl_pl", "fleurs-pt_br",
               "fleurs-vi_vn", "fleurs-cmn_hans_cn"]
POOLS = {
    "English": (["ls-clean", "ls-other"], False),
    "FLEURS-en": (["fleurs-en_us"], False),
    "FLEURS-13": ([s for s in FLEURS_SETS if s != "fleurs-en_us"], False),
    "FLEURS-13-macro": ([s for s in FLEURS_SETS if s != "fleurs-en_us"], True),
}


def load_dir(directory=SWEEP, prefix=""):
    """{scheme: record} for the files with this prefix ("" excludes pilot- files)."""
    recs = {}
    for p in sorted(Path(directory).glob("*.json")):
        if (prefix and not p.name.startswith(prefix)) or (not prefix and p.name.startswith("pilot-")):
            continue
        r = json.loads(p.read_text())
        recs[r["scheme"]] = r
    return recs


def pool_sets(pool):
    if pool in POOLS:
        return POOLS[pool]
    return pool.split(","), False


def have(rec, sets):
    return all(s in rec["sets"] for s in sets)


def arrays(rec, sets):
    e = np.concatenate([np.asarray(rec["sets"][s]["utt_errors"], float) for s in sets])
    w = np.concatenate([np.asarray(rec["sets"][s]["utt_ref_words"], float) for s in sets])
    return e, w


def rate(rec, sets, macro=False):
    if macro:
        return float(np.mean([rec["sets"][s]["errors"] / max(1, rec["sets"][s]["ref_words"]) for s in sets]))
    e, w = arrays(rec, sets)
    return float(e.sum() / w.sum())


def paired_ci(ra, rb, pool, resamples=10000, seed=0):
    """(rate_a, rate_b, diff, lo, hi) as fractions, for records ra, rb over a pool (name or set list)."""
    sets, macro = pool_sets(pool) if isinstance(pool, str) else (list(pool), False)
    for s in sets:
        assert ra["sets"][s]["ids"] == rb["sets"][s]["ids"], f"utterance ids differ between schemes on {s}"
    rng = np.random.RandomState(seed)
    if macro:
        parts = []
        for s in sets:
            ea, wa = arrays(ra, [s])
            eb, _ = arrays(rb, [s])
            idx = rng.randint(0, len(wa), size=(resamples, len(wa)))
            parts.append((ea[idx].sum(1) - eb[idx].sum(1)) / np.maximum(wa[idx].sum(1), 1))
        diffs = np.mean(parts, axis=0)
    else:
        ea, w = arrays(ra, sets)
        eb, _ = arrays(rb, sets)
        idx = rng.randint(0, len(w), size=(resamples, len(w)))
        diffs = (ea[idx].sum(1) - eb[idx].sum(1)) / w[idx].sum(1)
    lo, hi = np.percentile(diffs, [2.5, 97.5])
    a, b = rate(ra, sets, macro), rate(rb, sets, macro)
    return a, b, a - b, float(lo), float(hi)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("a")
    ap.add_argument("b", nargs="?", default="f32")
    ap.add_argument("--pool", default="English")
    ap.add_argument("--prefix", default="")
    ap.add_argument("--dir", default=str(SWEEP))
    ap.add_argument("--resamples", type=int, default=10000)
    x = ap.parse_args()
    recs = load_dir(x.dir, x.prefix)
    ra, rb = recs[x.a], recs[x.b]
    sets, _ = pool_sets(x.pool)
    n = sum(len(ra["sets"][s]["ids"]) for s in sets)
    a, b, d, lo, hi = paired_ci(ra, rb, x.pool, x.resamples)
    print(f"{x.pool}: {x.a} {a * 100:.2f}%  {x.b} {b * 100:.2f}%")
    print(f"diff ({x.a} - {x.b}) = {d * 100:+.2f} pts, 95% paired bootstrap CI [{lo * 100:+.2f}, {hi * 100:+.2f}] "
          f"({x.resamples} resamples, seed 0, n={n})")


if __name__ == "__main__":
    main()
