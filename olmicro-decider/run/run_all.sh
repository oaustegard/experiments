#!/bin/bash
cd /home/user/experiments/olmicro-decider
T=${THREADS:-2}
for ev in dev ood td; do for m in base sft; do
  [ "$m$ev" = basedev ] && continue
  python3 -I run/zeroshot.py run $m $ev --threads $T
done; done
python3 -I run/zeroshot.py summary > /dev/null
echo CHAIN_DONE
