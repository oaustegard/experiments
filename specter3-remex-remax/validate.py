"""Our float1024 ranking nDCG@10 per set against the published SPECTER3-base column (results page, table C1).

    python3 validate.py OUT_PREFIX PUBLISHED_CSV
The CSV is the page's C1 per-set table cut to (Set, SPECTER3-base). It checks the encode and the
readers: a T4 fp16 encode should land within a few thousandths of the published bf16 numbers.
"""
import csv
import sys

import numpy as np

NAMES = {
    "relish": "RELISH", "litsearch": "LitSearch", "adhteb": "ADHTEB (4 cohorts)",
    "abstractive_descriptions": "Abstractive descriptions", "citations_mix5_test_in": "Citations",
    "citations_mix5_test_out": "Citations (_out)", "patent_citations_mix5_test_in": "Patent citations",
    "patent_citations_mix5_test_out": "Patent citations (_out)", "paper": "Paper", "quote": "Quote",
    "statement": "Statement", "search_test_in": "Search", "search_test_out": "Search (_out)", "mdcr": "MDCR",
    "cure": "CURE", "bioasq_synergy_paper": "BioASQ Synergy papers", "patentmatch": "PatentMatch", "mir": "MIR",
    "qasper_evidence_reranking": "QASPER", "bioasq_task_b_answer": "BioASQ answers",
    "bioasq_synergy_snippet": "BioASQ Synergy snippets", "quote_long_query": "Long-query quote",
    "paper_long_query": "Long-query paper",
    # PatRepEval: names inferred from the folder names, checked by the numbers
    "patrepeval_patent_cite": "Patent → cited patent", "patrepeval_patent_paper_citation": "Patent → cited paper",
    "patrepeval_paper_patent_retrieval": "Paper → citing patent", "patrepeval_ppp_paper_patent": "Paper → disclosing patent",
    "patrepeval_pqr_patent_paper": "Patent → inventor's paper", "patrepeval_pqr_paper_patent": "Paper → author's patent",
}

z = np.load(sys.argv[1] + "_perquery.npz")
pub = {r["Set"]: r["SPECTER3-base"] for r in csv.DictReader(open(sys.argv[2]))}
diffs = []
print("| set | published | ours (float1024) | Δ |\n|---|---:|---:|---:|")
for ours, name in NAMES.items():
    k = f"float1024|rank|{ours}"
    if k not in z.files:
        continue
    o, p = float(z[k].mean()), float(pub[name])
    diffs.append(o - p)
    print(f"| {name} | {p:.3f} | {o:.3f} | {o - p:+.3f} |")
d = np.array(diffs)
print(f"\n{len(d)} sets: mean Δ {d.mean():+.4f}, mean |Δ| {np.abs(d).mean():.4f}, max |Δ| {np.abs(d).max():.4f}")
