#!/bin/bash
# Runs the remaining jobs, keeping at most 4 single-thread trainings at once (4 CPUs).
# Seed-0 nested arms of sentiment/shitpost/sarcasm are rerun into <label>-s0-nested.json (the first pass scored
# every prefix with the r1 weights; its sep and svd arms are unaffected and stay in <label>-s0.json).
cd "$(dirname "$0")/.."
for job in "topic 0 all" "sentiment 0 nested" "shitpost 0 nested" "sarcasm 0 nested" "topic 1 all" "topic 2 all" \
           "sentiment 1 all" "shitpost 1 all" "sarcasm 1 all" "sentiment 2 all" "shitpost 2 all" "sarcasm 2 all"; do
  set -- $job
  while [ "$(pgrep -fc 'run/nested.py')" -ge 4 ]; do sleep 10; done
  if [ "$3" = nested ]; then
    setsid python3 -I run/nested.py --label $1 --seed $2 --threads 1 --arms nested --tag=-nested > logs/$1-s$2-nested.log 2>&1 &
  else
    setsid python3 -I run/nested.py --label $1 --seed $2 --threads 1 > logs/$1-s$2.log 2>&1 &
  fi
  sleep 5
done
