"""Download a sample of the PubMed baseline and keep title, abstract and MeSH headings.

Files are sorted by PMID, so a stride across the range samples publication years.
Each file is parsed to data/medline/<name>.jsonl.gz as soon as it lands (resumable).
"""
from __future__ import annotations

import gzip
import json
import sys
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import DATA  # noqa: E402

BASE = "https://ftp.ncbi.nlm.nih.gov/pubmed/baseline/pubmed26n{:04d}.xml.gz"
OUT = DATA / "medline"
FILES = list(range(100, 1100, 25))  # 40 files, PMIDs roughly 1990s to 2010s


def text(el):
    return "".join(el.itertext()).strip() if el is not None else ""


def one(n: int) -> str:
    out = OUT / f"{n:04d}.jsonl.gz"
    if out.exists():
        return f"{n} cached"
    raw = OUT / f"{n:04d}.xml.gz"
    urllib.request.urlretrieve(BASE.format(n), raw)
    kept = 0
    tmp = out.with_suffix(".tmp")
    with gzip.open(raw) as f, gzip.open(tmp, "wt") as w:
        for _, el in ET.iterparse(f, events=("end",)):
            if el.tag != "PubmedArticle":
                continue
            art = el.find("MedlineCitation/Article")
            abst = " ".join(text(a) for a in art.findall("Abstract/AbstractText")) if art is not None else ""
            if abst:
                mesh = [text(d) for d in el.findall("MedlineCitation/MeshHeadingList/MeshHeading/DescriptorName")]
                w.write(json.dumps({"t": text(art.find("ArticleTitle")), "a": abst, "m": mesh}) + "\n")
                kept += 1
            el.clear()
    tmp.rename(out)
    raw.unlink()
    return f"{n} kept {kept}"


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        for msg in ex.map(one, FILES):
            print(msg, flush=True)
