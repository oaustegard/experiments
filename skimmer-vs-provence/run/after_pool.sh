#!/bin/sh
# Max-pooling rescore of the three skimmer checkpoints (no retraining), after run/after_train.sh.
set -e
H=$(cd "$(dirname "$0")/.." && pwd); cd "$H"
T=../tool-output-skimmer/out/models/skimmer-17m/best.pt
for ds in hotpot 2wiki; do
  python3 run/score.py --arm ckpt:shipped_fp32_max:$T --pool max --dataset $ds 2>&1 | grep -v -i warn | tail -1
  for a in mix_squad mix_squad_hotpot; do
    python3 run/score.py --arm ckpt:${a}_max:out/$a/best.pt --pool max --dataset $ds 2>&1 | grep -v -i warn | tail -1
  done
done
POOL=max python3 run/eval_tool.py shipped_fp32_max=$T mix_squad_max=out/mix_squad/best.pt mix_squad_hotpot_max=out/mix_squad_hotpot/best.pt 2>&1 | grep -v -i warn
ARMS=provence,skimmer,shipped_fp32,shipped_fp32_max,mix_squad,mix_squad_max,mix_squad_hotpot,mix_squad_hotpot_max,bm25,random
python3 run/evaluate.py --dataset hotpot --arms $ARMS --tag round2 > /dev/null
python3 run/evaluate.py --dataset 2wiki --arms $ARMS > /dev/null
echo POOL_DONE
