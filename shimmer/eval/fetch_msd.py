"""Fetch the MSD tag-vector fixture's PubMed records (title + abstract) from E-utilities, <= 3 requests/s.

Reads the PMIDs from sparseup-v2-msd-probe/tag-vector/data/fixture_labels.tsv (the 1,241 fixture docs) and writes
data/msd/pubmed.json: {pmid: {"title", "abstract"}}.
"""
import json
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

FIX = Path("/home/user/experiments/sparseup-v2-msd-probe/tag-vector/data")
OUT = Path(__file__).resolve().parent / "data" / "msd" / "pubmed.json"
pmids = [l.split("\t")[0] for l in open(FIX / "fixture_labels.tsv") if l.strip()]
got = json.loads(OUT.read_text()) if OUT.exists() else {}
todo = [p for p in pmids if p not in got]
print(len(pmids), "pmids,", len(todo), "to fetch", flush=True)
for i in range(0, len(todo), 200):
    batch = todo[i:i + 200]
    data = urllib.parse.urlencode({"db": "pubmed", "id": ",".join(batch), "retmode": "xml", "rettype": "abstract"}).encode()
    req = urllib.request.Request("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi", data=data,
                                 headers={"User-Agent": "shimmer-eval/0.1"})
    for attempt in range(4):
        try:
            xml = urllib.request.urlopen(req, timeout=120).read()
            break
        except Exception as e:
            print("retry", attempt, e, flush=True)
            time.sleep(2 ** attempt)
    else:
        raise SystemExit("efetch failed")
    for art in ET.fromstring(xml).iter("PubmedArticle"):
        pmid = art.findtext("MedlineCitation/PMID")
        title = "".join(art.find("MedlineCitation/Article/ArticleTitle").itertext()) if art.find("MedlineCitation/Article/ArticleTitle") is not None else ""
        parts = ["".join(a.itertext()).strip() for a in art.findall("MedlineCitation/Article/Abstract/AbstractText")]
        got[pmid] = {"title": title.strip(), "abstract": " ".join(p for p in parts if p)}
    print(i + len(batch), "fetched; have", len(got), flush=True)
    OUT.write_text(json.dumps(got, ensure_ascii=False))
    time.sleep(0.5)
missing = [p for p in pmids if p not in got]
print("missing", len(missing), missing[:10])
