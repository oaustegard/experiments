"""Download BeIR/<name> + BeIR/<name>-qrels test splits to data/beir/<name>/ (parquet + tsv)."""
from pathlib import Path

from huggingface_hub import hf_hub_download

OUT = Path(__file__).resolve().parent / "data" / "beir"
for n in ["scifact", "nfcorpus", "fiqa", "arguana"]:
    d = OUT / n; d.mkdir(parents=True, exist_ok=True)
    for repo, fn in [(f"BeIR/{n}", "corpus/corpus-00000-of-00001.parquet"), (f"BeIR/{n}", "queries/queries-00000-of-00001.parquet"), (f"BeIR/{n}-qrels", "test.tsv")]:
        p = hf_hub_download(repo, fn, repo_type="dataset", local_dir=d / repo.split("/")[1])
        print(n, fn, p, flush=True)
