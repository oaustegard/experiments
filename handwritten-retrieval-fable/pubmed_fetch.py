"""External resource: a sample of the PubMed 2026 baseline (titles, abstracts, MeSH headings).
Downloads every 9th file from 500..1049 and keeps only the text fields, one jsonl.gz per file."""
import gzip, json, re, subprocess, sys, html
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
OUT = Path(__file__).resolve().parent / "data" / "pubmed"
OUT.mkdir(parents=True, exist_ok=True)
ART = re.compile(r"<PubmedArticle>(.*?)</PubmedArticle>", re.S)
TI = re.compile(r"<ArticleTitle[^>]*>(.*?)</ArticleTitle>", re.S)
AB = re.compile(r"<AbstractText[^>]*>(.*?)</AbstractText>", re.S)
MH = re.compile(r"<DescriptorName[^>]*>(.*?)</DescriptorName>")
TAG = re.compile(r"<[^>]+>")
def one(n):
    dst = OUT / f"{n:04d}.jsonl.gz"
    if dst.exists(): return n, "have"
    raw = OUT / f"{n:04d}.xml.gz"
    url = f"https://ftp.ncbi.nlm.nih.gov/pubmed/baseline/pubmed26n{n:04d}.xml.gz"
    for attempt in range(4):
        r = subprocess.run(["curl", "-sS", "-m", "900", "--retry", "3", "-o", str(raw), url])
        if r.returncode == 0: break
    else:
        return n, None
    k = 0
    tmp = dst.with_suffix(".tmp")
    with gzip.open(raw, "rt", encoding="utf-8", errors="ignore") as f, gzip.open(tmp, "wt") as g:
        buf = f.read()
        for m in ART.finditer(buf):
            a = m.group(1)
            ab = " ".join(TAG.sub(" ", x) for x in AB.findall(a))
            if not ab: continue
            t = TI.search(a)
            g.write(json.dumps({"t": html.unescape(TAG.sub(" ", t.group(1))) if t else "", "a": html.unescape(ab), "m": MH.findall(a)}) + "\n")
            k += 1
    tmp.rename(dst); raw.unlink()
    return n, k
if __name__ == "__main__":
    files = list(range(500, 1050, 9))
    with ThreadPoolExecutor(3) as ex:
        for n, k in ex.map(one, files):
            print(n, k, flush=True)
