#!/bin/sh
# Score every arm (each resumes from its checkpoint file), then evaluate.
set -e
H=$(cd "$(dirname "$0")/.." && pwd); cd "$H"
SVP=../skimmer-vs-provence/out
SHIP=../tool-output-skimmer/out/models/skimmer-17m/best.pt
python3 run/score.py --arm bm25 --comb
for a in shipped:$SHIP mix_squad:$SVP/mix_squad/best.pt mix_squad_hotpot:$SVP/mix_squad_hotpot/best.pt; do
  python3 run/score.py --arm ckpt:$a 2>&1 | grep -v -i warn | tail -1
  python3 run/score.py --arm ckpt:$a --comb 2>&1 | grep -v -i warn | tail -1
done
python3 run/score.py --arm provence 2>&1 | grep -v -i "warn\|instantiate" | tail -1
python3 run/evaluate.py
echo SCORE_DONE
