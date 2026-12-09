#!/bin/sh
# Rebuild the domain-msd caches this arm fuses with (all gitignored): PubMed texts, alias dictionary,
# Shimmer arms A-C + BM25 (run_abc.py), stock SparseUp v2 on raw and alias-rewritten text (run_f_encode.py),
# then run_f.py, whose E1 guard and printed F4 check the rebuild against the recorded numbers.
set -e
X=/home/user/experiments
S=/tmp/claude-0/s/764673244718/scratchpad
mkdir -p $X/shimmer/eval/data/msd && cd $X/shimmer/eval && python3 fetch_msd.py
[ -s $S/hgnc.txt ] || curl -sS -o $S/hgnc.txt https://storage.googleapis.com/public-download-files/hgnc/tsv/tsv/hgnc_complete_set.txt
mkdir -p $X/shimmer/domain-msd/vb/data $X/shimmer/domain-msd/vb/tv/data
cp $X/sparseup-v2-msd-probe/data/msd_analytes.txt $X/shimmer/domain-msd/vb/data/
cd $X/shimmer/domain-msd/vb/tv && python3 build_vocab.py $S/hgnc.txt
cd $X/shimmer/domain-msd && python3 run_abc.py
[ -s $X/sparseup-v2/pack/hf/model.safetensors ] || python3 -c "from huggingface_hub import snapshot_download; snapshot_download('Linkup-Platform/linkup-sparseup-embed-v2', local_dir='$X/sparseup-v2/pack/hf')"
python3 run_f_encode.py raw alias
python3 run_f.py
