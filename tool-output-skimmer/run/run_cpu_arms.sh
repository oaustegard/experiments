#!/bin/bash
# CPU arms, sequential: label-source comparison on the same 1,500 train outputs, test = Helium labels on 400.
cd "$(dirname "$0")/.." || exit 1
D=data/rg0.jsonl.gz; V=out/labels_helium_val.jsonl; T=out/labels_helium_test.jsonl
python3 run/train.py --data $D --train-labels out/labels_lite_train.jsonl --val-labels $V --test-labels $T \
  --steps 900 --eval-every 300 --out out/arm5_lite1500 > out/arm5_lite1500.log 2>&1
python3 run/train.py --data $D --train-labels silver:out/ids_silver1500.txt --val-labels $V --test-labels $T \
  --steps 900 --eval-every 300 --out out/arm4_silver1500 > out/arm4_silver1500.log 2>&1
echo CPU_ARMS_DONE
