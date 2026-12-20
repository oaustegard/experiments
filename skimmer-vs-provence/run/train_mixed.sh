#!/bin/sh
# Train the mixed-domain skimmer arms with tool-output-skimmer's own trainer (512-token windows, Ettin-17m, bs 8).
# Tool data: run tool-output-skimmer's R2 fetch first (see RESULTS.md Method); prose data: run/build_prose.py.
# Each arm is skipped when out/<arm>/metrics.json exists.
set -e
P=$(cd "$(dirname "$0")/.." && pwd)/out
T=$(cd "$(dirname "$0")/../../tool-output-skimmer" && pwd)
cd "$T"
TOOL=out/labels_helium_train700.jsonl,out/labels_helium_val.jsonl
arm() {  # name, train labels, val labels, steps
  [ -f "$P/$1/metrics.json" ] && { echo "skip $1"; return; }
  python3 run/train.py --data data/rg0.jsonl.gz,$P/prose.jsonl.gz --train-labels "$2" --val-labels "$3" \
    --val-n 100000 --max-eval 100000 --test-labels out/labels_helium_test.jsonl --max-len 512 --bs 8 \
    --steps "$4" --eval-every 300 --out "$P/$1" 2>&1 | grep -v -i warn
}
arm mix_squad "$TOOL,$P/labels_squad_train.jsonl" "$P/labels_helium_val200.jsonl,$P/labels_squad_val.jsonl" 2000
arm mix_squad_hotpot "$TOOL,$P/labels_squad_train.jsonl,$P/labels_hotpot_train.jsonl" \
    "$P/labels_helium_val200.jsonl,$P/labels_squad_val.jsonl,$P/labels_hotpot_val.jsonl" 3000
echo TRAIN_DONE
