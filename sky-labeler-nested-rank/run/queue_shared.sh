#!/bin/bash
# Frozen shared-head arms: one process per label, seed and arm, at most 4 single-thread trainings at once.
cd "$(dirname "$0")/.."
python3 -I run/shared_head.py heads --seeds 0,1,2 --threads 4 > logs/shared-heads.log 2>&1 || exit 1
for label in topic sentiment shitpost sarcasm; do for seed in 0 1 2; do for arm in pool loo rand; do
  while [ "$(pgrep -fc 'run/shared_head.py arm')" -ge 4 ]; do sleep 10; done
  setsid python3 -I run/shared_head.py arm --label $label --seed $seed --arms $arm --threads 1 \
    > logs/shared-$label-s$seed-$arm.log 2>&1 &
  sleep 5
done; done; done
wait
