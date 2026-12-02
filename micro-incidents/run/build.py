"""Build web/data.json and data/micro-incidents.csv from data/rows.json.

Each row in rows.json carries the source's own numbers (events and exposures, or a
rate and the sample it rests on) plus the verbatim quote they came from. This script
computes the micro-incident value, a 90% range and the conversions the page shows,
and refuses a row whose `check` strings are not in its quote.

    python3 run/build.py            # writes web/data.json and data/micro-incidents.csv
"""
import csv
import json
import math
import sys
from datetime import date
from pathlib import Path

from scipy.stats import beta

ROOT = Path(__file__).resolve().parent.parent
ROWS = ROOT / "data" / "rows.json"
OUT_JSON = ROOT / "web" / "data.json"
OUT_CSV = ROOT / "data" / "micro-incidents.csv"

CATEGORIES = {"breakin", "outage", "leak", "error", "company"}
K_DEFAULT = {"high": 1.5, "medium": 2.0, "low": 3.0}


def clopper_pearson(events, exposures, level=0.90):
    """Exact binomial interval on events/exposures."""
    a = (1 - level) / 2
    lo = 0.0 if events == 0 else beta.ppf(a, events, exposures - events + 1)
    hi = 1.0 if events == exposures else beta.ppf(1 - a, events + 1, exposures - events)
    return float(lo), float(hi)


def widen(p, f):
    """Scale p by f on the odds scale, so a widened range never passes 0 or 1."""
    if p <= 0 or p >= 1:
        return p
    o = p / (1 - p) * f
    return o / (1 + o)


def per_day(p, days):
    """Probability per day that compounds to p over `days` days."""
    if days is None or days == 1:
        return p
    if p >= 1:
        return 1.0
    return -math.expm1(math.log1p(-p) / days)


def build_row(r, baseline_daily):
    errs = []
    for f in ("id", "title", "category", "endpoint", "exposure", "source_url", "quote", "confidence", "hook",
              "what", "measured", "caveat", "odds_unit", "calc_noun"):
        if not r.get(f):
            errs.append(f"missing {f}")
    if r.get("category") not in CATEGORIES:
        errs.append(f"bad category {r.get('category')!r}")
    checks = r.get("check") or []
    if not checks and r.get("quote_kind") != "paraphrase":
        errs.append("no check strings for a verbatim quote")
    quote = r.get("quote", "")
    for c in checks:
        if c not in quote:
            errs.append(f"check string {c!r} not in quote")

    events, exposures, rate = r.get("events"), r.get("exposures"), r.get("rate")
    if events is not None and exposures:
        p = events / exposures
        lo, hi = clopper_pearson(events, exposures)
        method = "count"
    elif rate is not None:
        p = rate
        n = r.get("sample")
        if n:
            ev = round(rate * n)
            lo, hi = clopper_pearson(ev, n)
            method = "rate+sample"
        else:
            lo = hi = p
            method = "rate"
    else:
        errs.append("needs events+exposures or rate")
        return None, errs

    k = r.get("k") or K_DEFAULT.get(r.get("confidence"), 2.0)
    lo, hi = widen(lo, 1 / k), widen(hi, k)
    days = r.get("duration_days")
    out = dict(r)
    out.update(
        p=p,
        method=method,
        k=k,
        micro=p * 1e6,
        micro_low=lo * 1e6,
        micro_high=hi * 1e6,
        one_in=(1 / p) if p > 0 else None,
        micro_per_day=per_day(p, days) * 1e6 if days else None,
        micro_per_day_low=per_day(lo, days) * 1e6 if days else None,
        micro_per_day_high=per_day(hi, days) * 1e6 if days else None,
        company_days=(p * 1e6 / baseline_daily) if baseline_daily else None,
    )
    return out, errs


def main():
    data = json.loads(ROWS.read_text())
    base = data["baseline"]
    baseline_daily = per_day(base["annual_probability"], 365) * 1e6
    rows, bad = [], 0
    seen = set()
    for r in data["rows"]:
        row, errs = build_row(r, baseline_daily)
        if r.get("id") in seen:
            errs.append("duplicate id")
        seen.add(r.get("id"))
        if errs:
            bad += 1
            print(f"REJECT {r.get('id')}: {'; '.join(errs)}", file=sys.stderr)
            continue
        rows.append(row)
    rows.sort(key=lambda x: x["micro"])
    out = {
        "built": date.today().isoformat(),
        "baseline": dict(base, micro_per_day=baseline_daily),
        "rows": rows,
    }
    OUT_JSON.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    cols = ["id", "title", "category", "endpoint", "exposure", "duration_days", "micro", "micro_low",
            "micro_high", "one_in", "micro_per_day", "company_days", "events", "exposures", "rate", "sample",
            "method", "k", "confidence", "period", "population", "source_name", "source_url", "quote"]
    with OUT_CSV.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)
    print(f"{len(rows)} rows built, {bad} rejected; baseline {baseline_daily:.2f} micro-incidents/day")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
