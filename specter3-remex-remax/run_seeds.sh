#!/bin/sh
# Rotation-seed check: the seed-dependent 1- and 2-bit arms at seeds 1 and 2 (seed 0 is results.json).
set -e
S=/tmp/claude-0/s/764673244718/scratchpad
cd "$(dirname "$0")"
ARMS="bin1024,rescore1024,rescore256,remax1_sym_u1024,remax1_sym_c1024,remax1_asym_u1024,remax1_asym_c1024,remex1c1024,remex2u1024,remax1_asym_u256"
for s in 1 2; do
  BENCH_SEED=$s python3 bench.py $S/sbdata $S/sb/manifest.json $S/full results_seed$s --arms "$ARMS" 2>&1 | grep -v -i warn
done
