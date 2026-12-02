# Micro-incidents

A page that puts enterprise IT risks on one scale, after Hugo Montenegro's
[Micromorts](https://hugo0.com/micromorts). A micro-incident is a one-in-a-million chance that one
exposure ends in a stated bad outcome: a security compromise, an outage, or data lost, leaked or
wrong. Live at <https://austegard.com/experiments/micro-incidents/web/>.

58 rows, from 0.00001 micro-incidents (one object in Amazon S3 for a year, by AWS's design target)
to 910,000 (one audited business spreadsheet containing an error). The yardstick is a
*company-day*: 230 micro-incidents, from the UK Cyber Security Breaches Survey 2025/26 (2,112
businesses; 43% saw a breach or attack in a year and 19% of those had a negative outcome, so 8.2%
a year). Cyentia's IRIS 2025 model gives 9.3% a year for a typical organization by a different
method.

Some rows, per exposure:

| Row | Micro-incidents | Odds |
|---|---|---|
| One hard drive, one day (Backblaze Q2 2026) | 47 | 1 in 21,000 |
| One work account with MFA, five months (Microsoft) | 79 | 1 in 12,700 |
| One work account without MFA, five months | 10,000 | 1 in 99 |
| One public git commit leaks a secret (GitGuardian 2026) | 15,000 | 1 in 68 |
| One deployment by an elite team fails (DORA 2024) | 50,000 | 1 in 20 |
| One phishing email gets clicked (ETH Zurich field study) | 57,000 | 1 in 18 |
| One click goes on to hand over credentials or enable a macro | 730,000 | 1 in 1.4 |

## How the numbers are made

- `research/*.json`: the rows four web-research agents gathered on 2026-12-02 (security, outages,
  data loss, baseline), each with source URL, a short verbatim quote and notes on what was
  retrieved and what was inferred.
- `run/curate.py`: picks 58 of the 77 candidate rows and pins each one's inputs as numbers
  (events and exposures, or a rate and its sample size), with the strings that must appear in its
  quote and a model-doubt factor *k*.
- `run/build.py`: refuses a row whose check strings are not in its quote, then computes the value,
  an exact Clopper–Pearson 90% interval widened by *k* on the odds scale, the per-day conversion
  1 − (1 − p)^(1/days) and the company-day equivalent. Writes `web/data.json` and
  `data/micro-incidents.csv`.

```bash
python3 run/curate.py research && python3 run/build.py
```

## Limits

- The researchers quoted at most 15 words per source, so most quotes hold one of the two numbers
  and the other is described in the row's notes. Three rows have a paraphrase instead of a quote
  and are labelled so on the page.
- Many rows are vendor telemetry or surveys (Sophos, Veeam, Tessian, KnowBe4, Keyfactor) and carry
  k = 3. The DORA change-failure figure was read from Octopus Deploy's copy of the DORA 2024 table;
  the DORA PDF was too large to fetch.
- Outcomes differ by row: a misdirected email and a ransomware attack are both incidents and not
  the same size. Each row states what counts.
- Not found with a usable denominator: misdirected emails per email sent (ICO), exposed databases
  per database, malicious packages per install, time-to-abuse of leaked keys, power-supply and NIC
  failure rates, outages per cloud region-year.

Prior art: Bob Rudis's [micropwn](https://rud.is/b/2011/03/05/micropwns-risk-microprobabilities-for-infosec/)
(2011) proposed the unit and asked for the data; Radanliev et al. (Computers in Industry, 2018)
adapted the micromort to IoT cyber risk to estimate economic impact. Neither tabulates per-exposure
rates. Two web searches found no page that does.
