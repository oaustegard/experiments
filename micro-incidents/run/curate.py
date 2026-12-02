"""Merge the four research files into data/rows.json.

The research files (security, outage, data loss, baseline) were written by web
research agents with free-text numbers. This script picks the rows the page uses
and pins each one's inputs as numbers, so build.py can recompute everything.
Fields not overridden here (endpoint, caveat, population, period, source, quote,
hook) come from the research row as written.

    python3 run/curate.py <research_dir>
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# id: overrides. cat = category; unit = short exposure label; days = duration of one
# exposure in days (None for per-event rows); ev/ex = counts; rate/sample when the
# source gives a share; check = strings that must appear in the quote; k = model doubt.
PICK = {
    # ---------------- compromise ----------------
    "phish-email-click-eth-field-study": dict(cat="compromise", title="One phishing email reaches an employee", unit="per email", ev=6680, ex=117864, check=["6,680", "117,864"], k=1.5, calc=10000, hint="A 1,000-person company that runs ten drills a year sends 10,000.", featured=True),
    "phish-click-to-credentials-or-macro-eth-field-study": dict(cat="compromise", title="One click on a phishing link", unit="per click", ev=4885, ex=6680, kind="paraphrase", quote="Participants fell for 4,885 simulated phishing emails, 4.14% of all sent and 73.13% of all clicked (Section III-G, p.7).", k=1.5, calc=10),
    "first-simulated-phish-failure-knowbe4-baseline": dict(cat="compromise", title="One employee's first phishing test, before training", unit="per employee", rate=0.331, sample=14_500_000, check=["33.1%"], k=3, calc=100),
    "email-is-malicious-cloudflare": dict(cat="compromise", title="One email arrives at a protected inbox", unit="per email", ev=250_000_000, ex=13_000_000_000, check=["250 million"], k=2, calc=1000, endpoint_prefix="The email is malicious (an attempt, not yet a compromise). "),
    "login-is-credential-stuffing-dbir-2025": dict(cat="compromise", title="One sign-in attempt at a company's single sign-on", unit="per login attempt", rate=0.19, check=["19%"], k=2, calc=100),
    "login-uses-breached-credential-google": dict(cat="compromise", title="One web sign-in", unit="per login", ev=315_000, ex=21_000_000, check=["1.5%"], k=2, calc=100),
    "mfa-account-compromise-microsoft": dict(cat="compromise", title="One work account with MFA, five months", unit="per account, 5 months", days=153, rate=7.9e-5, check=["0.0079%"], k=2, calc=1000, featured=True),
    "no-mfa-account-compromise-microsoft": dict(cat="compromise", title="One work account without MFA, five months", unit="per account, 5 months", days=153, rate=0.010071, kind="paraphrase", quote="The study estimates the median compromise risk for accounts without MFA at 1.0071%.", k=2, calc=1000, featured=True),
    "exposed-honeypot-compromised-24h": dict(cat="compromise", title="One weakly configured server exposed to the internet, first day", unit="per server-day", days=1, ev=256, ex=320, check=["80%", "320"], k=2, calc=1),
    "cve-observed-exploited-epss-v3": dict(cat="compromise", title="One published vulnerability (CVE)", unit="per CVE", ev=12243, ex=192035, check=["12,243", "192,035"], k=1.5, calc=100),
    "package-malicious-npm-pypi-2019-snapshot": dict(cat="compromise", title="One package in npm or PyPI (2019)", unit="per package", ev=48, ex=1_184_346, check=["7 malicious packages in PyPI", "41 malicious packages in Npm"], k=2, calc=1000, hint="A typical web app pulls in about a thousand transitive dependencies."),
    "pypi-new-project-malware-report": dict(cat="compromise", title="One new PyPI project (2025)", unit="per new project", ev=2000, ex=130000, check=["2000"], k=3, calc=1000),
    "ai-suggested-package-hallucinated": dict(cat="compromise", title="One package name suggested by an AI code generator", unit="per suggested package", ev=440445, ex=2_230_000, check=["440,445"], k=1.5, calc=100, endpoint_prefix="The package does not exist, so an attacker could publish one under that name. "),
    "usb-drive-dropped-opened": dict(cat="compromise", title="One USB stick dropped on a campus", unit="per dropped stick", ev=135, ex=297, check=["135 of the 297"], k=1.5, calc=10),
    "copilot-generated-program-vulnerable": dict(cat="compromise", title="One security-sensitive program written by Copilot (2021)", unit="per program", rate=0.40, sample=1689, check=["40%"], k=2, calc=10),
    "hf-hub-model-flagged-unsafe": dict(cat="compromise", title="One model repository on Hugging Face", unit="per repository", ev=51700, ex=1_410_000, check=["51,700"], k=3, calc=100),
    "ransomware-claim-policy-year-coalition": dict(cat="compromise", title="One insured company, one year: a ransomware claim", unit="per company-year", days=365, rate=0.0032, check=["0.32%"], k=2, calc=1),
    "ransomware-org-year-sophos-survey": dict(cat="compromise", title="One mid-sized company, one year: hit by ransomware (survey)", unit="per company-year", days=365, ev=2950, ex=5000, check=["59%"], k=3, calc=1),
    # ---------------- outage ----------------
    "hdd-drive-day": dict(cat="outage", title="One hard drive, one day", unit="per drive-day", days=1, ev=1498, ex=31_553_350, check=["31,553,350", "1,498"], k=1.5, calc=182500, hint="500 drives running for a year is 182,500 drive-days.", featured=True),
    "ssd-drive-day": dict(cat="outage", title="One SSD, one year", unit="per drive-year", days=365, rate=0.009, check=["0.90%"], k=2, calc=500),
    "flash-uncorrectable-drive-day": dict(cat="data_loss", title="One flash drive, one day: an error ECC cannot fix", unit="per drive-day", days=1, rate=0.004, check=["2–6 out of 1,000 drive days"], k=2, calc=365),
    "dram-machine-year-uncorrectable": dict(cat="outage", title="One server, one year: an uncorrectable memory error", unit="per server-year", days=365, rate=0.013, check=["1.3%"], k=1.5, calc=100),
    "server-year-hardware-repair": dict(cat="outage", title="One cloud server, one year: a hardware repair", unit="per server-year", days=365, ev=9, ex=116.7, check=["around 8%"], k=2, calc=100),
    "gpu-day-llama3-training": dict(cat="outage", title="One GPU in a training cluster, one day", unit="per GPU-day", days=1, ev=419, ex=884736, check=["419"], k=1.5, calc=16384, hint="Meta ran 16,384 GPUs at once."),
    "cpu-silent-data-corruption": dict(cat="data_loss", title="One server CPU that silently computes wrong answers", unit="per CPU", rate=0.001, check=["one fault within a thousand devices"], k=2, calc=1000),
    "load-balancer-year-failure": dict(cat="outage", title="One data-centre load balancer, one year", unit="per device-year", days=365, rate=0.2, check=["1 in 5"], k=2, calc=10),
    "deployment-change-failure": dict(cat="outage", title="One deployment by an elite software team", unit="per deployment", rate=0.05, check=["5%"], k=2, calc=250, hint="Daily deploys for a working year is about 250.", featured=True, endpoint="The change degrades service and needs a fix, rollback or hotfix (DORA change failure rate). Elite cluster; lower-performing clusters report 10% to 40%."),
    "cloud-provider-day-major-outage": dict(cat="outage", title="One big cloud provider, one day: a major outage", unit="per provider-day", days=1, ev=46, ex=7470, kind="paraphrase", quote="The report tallies major outages per provider from 2020-01-01 to 2026-10-26 (AWS 14, with Azure and Google Cloud making 46 across the three), over 2,490 days per provider.", k=3, calc=365),
    "dc-operator-three-year-impactful-outage": dict(cat="outage", title="One data-centre operator, three years: an outage that matters", unit="per operator, 3 years", days=1095, rate=0.5, sample=754, check=["half (50%)"], k=3, calc=1),
    "enterprise-two-years-certificate-outages": dict(cat="outage", title="One enterprise, two years: two or more expired-certificate outages", unit="per company, 2 years", days=730, rate=0.81, sample=1231, check=["(81%)"], k=3, calc=1),
    "letsencrypt-caa-bug-certificate": dict(cat="outage", title="One Let's Encrypt certificate, February 2020: forced revocation", unit="per certificate", ev=3_048_289, ex=116_000_000, check=["3,048,289"], k=1.5, calc=100),
    "subsea-cable-year-fault": dict(cat="outage", title="One undersea cable system, one year: a fault", unit="per cable-year", days=365, rate=0.35, check=["150–200"], k=2, calc=1, endpoint_prefix="Counted as mean faults per cable system per year, which slightly overstates the chance of at least one. "),
    "as-year-routing-incident": dict(cat="outage", title="One internet network, one year (2017): a routing outage, leak or hijack", unit="per network-year", days=365, rate=0.10, check=["Over 10%"], k=2, calc=1),
    # ---------------- data loss ----------------
    "s3-object-year-loss": dict(cat="data_loss", title="One object in Amazon S3, one year (design target)", unit="per object-year", days=365, rate=1e-11, check=["99.999999999%"], k=10, calc=1_000_000_000, hint="A billion objects is a mid-sized data lake.", k_reason="a design target, not an observed rate"),
    "ebs-volume-year-failure": dict(cat="data_loss", title="One cloud block-storage volume, one year (design figure)", unit="per volume-year", days=365, rate=0.0015, check=["0.1% - 0.2%"], k=1.5, calc=200),
    "git-commit-hardcoded-secret": dict(cat="data_loss", title="One public git commit", unit="per commit", ev=28_649_024, ex=1_940_000_000, check=["1.94 billion", "1.5%"], k=1.5, calc=5000, hint="A team of 20 engineers makes about 5,000 commits a year.", featured=True),
    "copilot-repo-leaks-secret": dict(cat="data_loss", title="One public repository with Copilot active: leaks a secret", unit="per repository", rate=0.064, sample=20000, check=["6.4%"], k=2, calc=10),
    "leaked-secret-still-valid-4yr": dict(cat="data_loss", title="One leaked secret, four years later: still works", unit="per leaked secret", rate=0.64, check=["64%"], k=1.5, calc=1),
    "docker-hub-image-contains-secret": dict(cat="data_loss", title="One public Docker image: ships a secret", unit="per image", ev=3_000_000, ex=15_000_000, check=["3 million"], k=2, calc=10),
    "crawled-web-page-live-secret": dict(cat="data_loss", title="One web page in an AI training crawl: holds a live secret", unit="per page", ev=2_760_000, ex=2_670_000_000, check=["2.76 Million"], k=2, calc=1000),
    "ios-app-hardcoded-secret": dict(cat="data_loss", title="One iPhone app: ships a hardcoded secret", unit="per app", rate=0.71, sample=156000, check=["71%"], k=3, calc=1),
    "s3-bucket-effectively-public": dict(cat="data_loss", title="One AWS S3 bucket: readable by anyone", unit="per bucket", rate=0.0148, check=["1.48 percent"], k=2, calc=200),
    "corporate-laptop-lost-per-year": dict(cat="data_loss", title="One corporate laptop, one year: lost or stolen", unit="per laptop-year", days=365, ev=86455, ex=3_676_195, check=["86,455"], k=2, calc=1000, featured=True),
    "audited-spreadsheet-has-errors": dict(cat="data_loss", title="One business spreadsheet put through an audit: has errors", unit="per spreadsheet", ev=49, ex=54, check=["49", "54 spreadsheets"], k=1.5, calc=1),
    "spreadsheet-formula-cell-error": dict(cat="data_loss", title="One cell in a large spreadsheet: holds an error", unit="per cell", rate=0.022, check=["2.2%"], k=2, calc=150, hint="A spreadsheet with 150 formulas."),
    "genomics-paper-excel-gene-name-error": dict(cat="data_loss", title="One genomics paper with an Excel gene list: mangled gene names", unit="per paper", ev=3436, ex=11117, check=["3,436/11,117"], k=1.5, calc=1),
    "shuttle-software-line-error": dict(cat="data_loss", title="One line of space shuttle flight software: an error", unit="per line of code", ev=3, ex=1_260_000, check=["420,000"], k=2, calc=420000),
    "open-source-line-static-analysis-defect": dict(cat="data_loss", title="One line of open-source code: a static-analysis defect", unit="per line of code", rate=0.00069, check=[".69"], k=2, calc=100000),
    "data-recovery-attempt-fails": dict(cat="data_loss", title="One data recovery attempt: fails (survey)", unit="per recovery", rate=0.58, check=["58%"], k=3, calc=1),
    "worker-emailed-wrong-person": dict(cat="data_loss", title="One office worker: has sent an email to the wrong person", unit="per worker, ever", rate=0.40, sample=2000, check=["40%"], k=3, calc=10),
}

BASE_PICK = {
    "uk-dsit-2025-26-breach-with-negative-outcome": dict(cat="baseline", title="One UK business, one year: a breach that cost something", unit="per business-year", days=365, rate=0.0817, sample=2112, check=["2,112"], k=2, calc=1, yardstick=True),
    "uk-dsit-2025-26-any-breach-or-attack": dict(cat="baseline", title="One UK business, one year: any breach or attack noticed", unit="per business-year", days=365, rate=0.43, sample=2112, check=["(43%)"], k=1.5, calc=1),
    "iris-2025-typical-org-incident": dict(cat="baseline", title="One organization, one year: a significant recorded incident", unit="per company-year", days=365, rate=0.093, check=["over 9%"], k=2, calc=1),
    "sec-8k-item-105-material-incident": dict(cat="baseline", title="One US public company, one year: a material cyber incident 8-K", unit="per company-year", days=365, ev=58, ex=21300, check=["58 companies"], k=1.5, calc=1, featured=True),
    "hhs-ocr-500-plus-breach": dict(cat="baseline", title="One US healthcare provider, one year: a 500+ record breach report", unit="per entity-year", days=365, ev=725, ex=822600, check=["822,600"], k=1.5, calc=1),
    "coalition-2025-claim-frequency-overall": dict(cat="baseline", title="One insured business, one year: a cyber insurance claim", unit="per policy-year", days=365, rate=0.0154, check=["1.54%"], k=2, calc=1),
    "coalition-2025-claim-frequency-over-100m-revenue": dict(cat="baseline", title="One insured company over $100M revenue, one year: a cyber claim", unit="per policy-year", days=365, rate=0.0572, check=["5.72%"], k=2, calc=1),
    "statcan-2025-business-cyber-incident": dict(cat="baseline", title="One Canadian business, one year: affected by a cyber incident", unit="per business-year", days=365, rate=0.16, check=["(16%)"], k=2, calc=1),
}


def num_or_none(v):
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def merge(src, o):
    r = {
        "id": src["id"],
        "title": o["title"],
        "category": o["cat"],
        "endpoint": (o.get("endpoint_prefix", "") + (o.get("endpoint") or src.get("endpoint") or "")).strip(),
        "exposure": src.get("exposure") or o["unit"],
        "exposure_unit": o["unit"],
        "duration_days": o.get("days"),
        "events": o.get("ev"),
        "exposures": o.get("ex"),
        "rate": o.get("rate"),
        "sample": o.get("sample"),
        "period": src.get("period"),
        "population": src.get("population"),
        "source_name": src.get("source_name"),
        "source_url": src.get("source_url"),
        "quote": o.get("quote") or src.get("quote") or src.get("quote_text"),
        "quote_kind": o.get("kind", "verbatim"),
        "check": o.get("check", []),
        "confidence": src.get("confidence"),
        "k": o.get("k"),
        "k_reason": o.get("k_reason") or src.get("confidence_reason"),
        "caveat": src.get("caveat"),
        "hook": src.get("hook"),
        "calc_default": o.get("calc", 100),
        "calc_hint": o.get("hint"),
        "featured": bool(o.get("featured")),
    }
    if o.get("yardstick"):
        r["quote"] = src.get("quote_text")
        r["source_url"] = src.get("quote_url") or src.get("source_url")
        r["source_name"] = (src.get("source_name") or "") + " — technical report"
    return r


def main(rd):
    rd = Path(rd)
    srcs = {}
    for f in ("security", "outage", "dataloss"):
        for r in json.loads((rd / f"{f}.json").read_text()):
            srcs[r["id"]] = r
    base = json.loads((rd / "baseline.json").read_text())
    for r in base["rows"]:
        srcs[r["id"]] = r
    rows, missing = [], []
    for pid, o in {**PICK, **BASE_PICK}.items():
        if pid not in srcs:
            missing.append(pid)
            continue
        rows.append(merge(srcs[pid], o))
    copy_file = ROOT / "data" / "copy.json"
    if copy_file.exists():
        # Reader-facing text, written for the page: plain title, what counts, how it was
        # measured, the caveat that matters, and the words for "1 in N ___".
        copy = json.loads(copy_file.read_text())
        for r in rows:
            c = copy.get(r["id"])
            if not c:
                missing.append(f"copy:{r['id']}")
                continue
            for k in ("title", "category", "hook", "caveat", "what", "measured", "odds_unit", "calc_noun", "one"):
                if c.get(k):
                    r[k] = c[k]
    rec = base["recommended_baseline"]
    yard = next(r for r in rows if r["id"] == rec["id"])
    out = {
        "baseline": {
            "id": rec["id"],
            "annual_probability": 0.0817,
            "label": "A UK government survey of 2,112 businesses (2025/26) puts the yearly chance of a breach or attack that actually costs something at about 1 in 12",
            "reasoning": (
                "The yardstick is the UK government's Cyber Security Breaches Survey 2025/26, a random sample of 2,112 businesses "
                "weighted to the 1.4 million UK businesses with employees. 43% identified a breach or attack in the previous 12 months, "
                "and 19% of those reported at least one negative outcome: money or data stolen, files or services unavailable, systems "
                "corrupted, a ransom paid. That makes 0.43 × 0.19 = 8.2% a year, or about 1 in 4,300 on any given day. It is chosen because "
                "its denominator is ordinary businesses, not known victims, insured firms or public companies. Cyentia's IRIS 2025 model, "
                "built a different way from public incident records, gives 9.3% a year for a typical organization, within about 15%. "
                "The survey counts only incidents a business noticed, and it is dominated by small firms: for large UK businesses the "
                "any-breach share is 69%, not 43%."
            ),
        },
        "rows": rows,
    }
    (ROOT / "data" / "rows.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(f"{len(rows)} rows; missing ids: {missing}; yardstick {yard['id']}")


if __name__ == "__main__":
    main(sys.argv[1])
