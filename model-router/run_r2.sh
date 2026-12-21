#!/bin/bash
# Round 2: every run, then the merges. Resumable: a run whose state file exists is skipped.
# usage: bash run_r2.sh [base=jhu-clsp/ettin-encoder-17m] [epochs=4]
set -u
cd "$(dirname "$0")"
BASE=${1:-jhu-clsp/ettin-encoder-17m}
EP=${2:-4}
S=${BASE##*-}
run() {  # loss targets seed
  local tag="${S}_$1_$2_s$3"
  [ -f "out/state_${tag}.pt" ] && { echo "skip $tag"; return; }
  python3 ettin2.py --base "$BASE" --loss "$1" --targets "$2" --seed "$3" --epochs "$EP" 2>&1 | grep -E "^${tag}|Error|error" || echo "FAILED $tag"
}
for s in 0 1 2 3; do run ce all $s; run ord all $s; done
run ord attn 0; run ord mlp 0
python3 soup.py "${S}-ce4" "${S}_ce_all_s0" "${S}_ce_all_s1" "${S}_ce_all_s2" "${S}_ce_all_s3" 2>&1 | grep -E "^soup"
python3 soup.py "${S}-ord4" "${S}_ord_all_s0" "${S}_ord_all_s1" "${S}_ord_all_s2" "${S}_ord_all_s3" 2>&1 | grep -E "^soup"
python3 soup.py "${S}-ordarms" "${S}_ord_all_s0" "${S}_ord_attn_s0" "${S}_ord_mlp_s0" 2>&1 | grep -E "^soup"
echo "R2 DONE $S"
