"""Sample arXiv papers with their abstracts into data/papers.jsonl.

    python3 run/prep.py [--n 100] [--seed 0]

Source: ccdv/arxiv-summarization, test split. Sentences are split at the dataset's tokenised full stops;
`@xmath<n>` becomes `[math]`, `@xcite` is dropped, and runs of spaces collapse. Kept: papers of 2,000-8,000 words.
"""
import argparse, json, random, re
from pathlib import Path
from huggingface_hub import hf_hub_download
import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parents[1]


def clean(t):
    t = re.sub(r"@xmath\d*", "[math]", t)
    t = re.sub(r"\s*@xcite\s*", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def sentences(t):
    return [s.strip() + " ." for s in re.split(r"(?<=\s)\.\s+", " " + clean(t) + " ") if len(s.split()) >= 4]


ap = argparse.ArgumentParser(); ap.add_argument("--n", type=int, default=100); ap.add_argument("--seed", type=int, default=0)
a = ap.parse_args()
p = hf_hub_download("ccdv/arxiv-summarization", "document/test-00000-of-00001.parquet", repo_type="dataset")
rows = [r for r in pq.read_table(p).to_pylist() if 2000 <= len(r["article"].split()) <= 8000]
pick = sorted(random.Random(a.seed).sample(range(len(rows)), a.n))
(HERE / "data").mkdir(exist_ok=True)
with open(HERE / "data/papers.jsonl", "w") as f:
    for i in pick:
        r = rows[i]
        sents = [s.replace(" .", ".").replace(" ,", ",") for s in sentences(r["article"])]
        f.write(json.dumps({"id": f"arxiv-test-{i}", "sents": sents, "abstract": clean(r["abstract"]).replace(" .", ".")}) + "\n")
print(len(rows), "eligible;", a.n, "sampled")
