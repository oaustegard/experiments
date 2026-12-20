#!/bin/sh
# Round 2 scoring, run after run/train_mixed.sh: every arm on HotpotQA and 2WikiMultihopQA, tool-output retention,
# then the metrics. Each score.py call resumes from its checkpoint file.
set -e
H=$(cd "$(dirname "$0")/.." && pwd); cd "$H"
T=../tool-output-skimmer/out/models/skimmer-17m/best.pt      # the shipped skimmer, fp32 (tool-output-skimmer/run/fetch_models.sh)
python3 run/score.py --arm provence --dataset 2wiki 2>&1 | grep --line-buffered -v -i warn | tail -1
for ds in hotpot 2wiki; do
  python3 run/score.py --arm ckpt:shipped_fp32:$T --dataset $ds 2>&1 | grep -v -i warn | tail -1
  for a in mix_squad mix_squad_hotpot; do
    python3 run/score.py --arm ckpt:$a:out/$a/best.pt --dataset $ds 2>&1 | grep -v -i warn | tail -1
  done
done
python3 run/eval_tool.py shipped_fp32=$T mix_squad=out/mix_squad/best.pt mix_squad_hotpot=out/mix_squad_hotpot/best.pt 2>&1 | grep -v -i warn
ARMS=provence,skimmer,shipped_fp32,mix_squad,mix_squad_hotpot,bm25,random
python3 run/evaluate.py --dataset hotpot --arms $ARMS --tag round2 > /dev/null
python3 run/evaluate.py --dataset 2wiki --arms $ARMS > /dev/null
echo AFTER_DONE
