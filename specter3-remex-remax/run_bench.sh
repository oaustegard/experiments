#!/bin/sh
# Full benchmark: all single-stage arms, then the two-stage retrieval arms (separate run: cached arms are 1.2 GB each).
set -e
S=/tmp/claude-0/s/764673244718/scratchpad
cd "$(dirname "$0")"
python3 bench.py $S/sbdata $S/sb/manifest.json $S/full results 2>&1 | grep -v -i warn
python3 bench.py $S/sbdata $S/sb/manifest.json $S/full results_2stage \
  --arms "bin1024,remax1_sym_c1024,float1024,remex4c1024,2st:bin1024>float1024,2st:bin1024>remex4c1024,2st:remax1_sym_c1024>float1024,2st:remax1_sym_c1024>remex4c1024" 2>&1 | grep -v -i warn
