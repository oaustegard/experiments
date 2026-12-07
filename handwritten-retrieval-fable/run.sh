#!/bin/sh
# Full pipeline, in order. About 1.5 h on 4 vCPUs, most of it the PubMed download and
# the weight searches. Run from this directory. Needs: numpy scipy scikit-learn lightgbm
# PyStemmer pytrec_eval-terrier.
set -e
mkdir -p data cache results
for n in arguana scifact nfcorpus; do
  [ -d data/$n ] || (cd data && curl -sSLO https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/$n.zip && unzip -q $n.zip)
done
# ArguAna
python3 arguana.py views && python3 arguana.py tune && python3 arg_tune2.py && python3 arg_final.py
python3 arg_snn.py && python3 arg_cls.py && python3 arg_negatives.py      # ideas that did not help
# external resource: PubMed sample -> PPMI-SVD term vectors
python3 pubmed_fetch.py && python3 pubmed_vec.py
# SciFact, NFCorpus
for n in scifact nfcorpus; do
  python3 views.py $n && python3 emb_views.py $n && python3 emb_views2.py $n
  python3 fuse.py $n && python3 second.py $n && python3 final_sn.py $n
done
python3 sf_cv.py && python3 ablate.py && python3 pubmed_overlap.py && python3 summarize.py
