#!/bin/bash
# The arm grid, one run at a time (each run writes its own results/<name>.json and is skipped when it exists).
cd "$(dirname "$0")/.."
R="python3 run/exp.py run"
for spec in "scifact 0" "nfcorpus 0" "scifact 1"; do
  set -- $spec
  $R --data $1 --seed $2 --pairs ict --eval0
  $R --data $1 --seed $2 --pairs ict --hard
  $R --data $1 --seed $2 --pairs sup
  $R --data $1 --seed $2 --pairs crop
  $R --data $1 --seed $2 --pairs sup --head train
  $R --data $1 --seed $2 --pairs sup --head only
  $R --data $1 --seed $2 --pairs ict --hard --head train
done
echo GRID DONE
