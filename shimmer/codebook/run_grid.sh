#!/bin/bash
# runs the 24-config grid, 3 at a time. usage: run_grid.sh SUITES
cd "$(dirname "$0")"
for N in 15 25 40; do for C in 0.4 0.3 0.25 0.2; do for H in n h; do
  f=""; [ $H = h ] && f="--hygiene"
  echo "python3 eval_grid.py --name n${N}_c${C}_${H} --neighbours $N --min-cos $C $f --suites $1 > results/log_n${N}_c${C}_${H}.$1.txt 2>&1"
done; done; done | xargs -P3 -I{} bash -c "{}"
