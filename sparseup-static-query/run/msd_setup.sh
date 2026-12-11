#!/bin/sh
# Rebuild the gitignored MSD caches this experiment reads (PubMed texts, alias dictionary, Shimmer arms A-C + BM25)
# and fetch the SparseUp v2 weights. Needs shimmer, sparseup-v2, sparseup-v2-msd-probe and sparseup-v2-msd-vocab checked out. Same steps as shimmer/domain-msd/dense/setup.sh up to the SparseUp encode.
set -e
X=$(cd "$(dirname "$0")/../.." && pwd)
S=${SCRATCH:-$X/sparseup-static-query/cache}
mkdir -p "$S" "$X/shimmer/eval/data/msd"
cd "$X/shimmer/eval" && python3 fetch_msd.py
[ -s "$S/hgnc.txt" ] || curl -sS -o "$S/hgnc.txt" https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt
mkdir -p "$X/shimmer/domain-msd/vb/data" "$X/shimmer/domain-msd/vb/tv/data"
cp "$X/sparseup-v2-msd-probe/data/msd_analytes.txt" "$X/shimmer/domain-msd/vb/data/"
cd "$X/shimmer/domain-msd/vb/tv" && python3 build_vocab.py "$S/hgnc.txt"
mkdir -p "$X/shimmer/domain-msd/data" && cp "$S/hgnc.txt" "$X/shimmer/domain-msd/data/hgnc.txt"
cd "$X/shimmer/domain-msd" && python3 run_abc.py
[ -s "$X/sparseup-v2/pack/hf/model.safetensors" ] || python3 -c "from huggingface_hub import snapshot_download; snapshot_download('Linkup-Platform/linkup-sparseup-embed-v2', local_dir='$X/sparseup-v2/pack/hf')"
echo MSD_SETUP_DONE
