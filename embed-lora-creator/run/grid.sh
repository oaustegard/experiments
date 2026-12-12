#!/bin/bash
# The arm grid. Each run writes results/<name>.json and is skipped when that file exists.
#   run/grid.sh        every arm in order
#   run/grid.sh 1 2    arms 1, 3, 5, ... with 2 threads; `run/grid.sh 2 2` takes the rest in a second shell
# An arm that loads another run's head (--dense-from) sits in the same half as the run that saves it.
cd "$(dirname "$0")/.."
ARMS=(
  # SciFact seed 0, head frozen: pairs from the text (cloze, look-alike batches, crops) and real queries
  "--data scifact --pairs ict --eval0"
  "--data scifact --pairs crop"
  "--data scifact --pairs ict --hard"
  "--data scifact --pairs sup"
  # the head: trained with the LoRA, and trained alone
  "--data scifact --pairs sup --head train"
  "--data scifact --pairs ict --hard --head train"
  "--data scifact --pairs sup --head only"
  "--data nfcorpus --pairs sup --eval0"
  "--data nfcorpus --pairs sup --head train --save"
  "--data scifact --seed 1 --pairs sup --head train --save"
  "--data scifact --seed 1 --pairs sup"
  "--data nfcorpus --pairs sup --head only"
  # a head trained on the other data set, frozen under a new LoRA
  "--data scifact --pairs sup --dense-from nfcorpus-sup-train-r2-s0 --eval0"
  "--data nfcorpus --pairs sup --dense-from scifact-sup-train-r2-s1 --eval0"
  "--data nfcorpus --pairs ict"
  "--data nfcorpus --pairs ict --head train"
  "--data scifact --pairs ict --head train"
  # longer runs
  "--data scifact --pairs sup --steps 1000 --eval-at 300"
  "--data scifact --pairs sup --head train --steps 1000 --eval-at 300"
  # the head pair at four times the learning rate
  "--data scifact --pairs sup --lr 2e-3"
  "--data scifact --pairs sup --head train --lr 2e-3"
  "--data nfcorpus --pairs sup --head train --lr 2e-3"
  "--data nfcorpus --pairs sup --lr 2e-3"
)
PART=${1:-0}; THREADS=${2:-0}
[ "$THREADS" -gt 0 ] && export OMP_NUM_THREADS=$THREADS MKL_NUM_THREADS=$THREADS
k=0
for arm in "${ARMS[@]}"; do
  k=$((k + 1))
  if [ "$PART" -eq 0 ] || [ $((k % 2)) -eq $((PART % 2)) ]; then python3 run/exp.py run $arm || echo "FAILED: $arm"; fi
done
echo "GRID DONE $PART"
