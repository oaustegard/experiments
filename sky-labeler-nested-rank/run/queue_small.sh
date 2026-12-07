#!/bin/bash
# Round 3 grid: every label, n, seed; 4 single-thread workers. Logs in logs/small-<label>-n<n>-s<seed>.log.
cd "$(dirname "$0")/.."
for n in 32 64 128; do for s in 0 1 2; do for L in topic sentiment shitpost sarcasm; do echo "$L $n $s"; done; done; done |
  xargs -P 4 -L 1 bash -c 'python3 -I run/small_n.py --label $0 --n $1 --seed $2 --threads 1 > logs/small-$0-n$1-s$2.log 2>&1; echo "done $0 n$1 s$2"'
echo ALLDONE
