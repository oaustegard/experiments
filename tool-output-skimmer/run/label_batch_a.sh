#!/bin/bash
# Batch A: Helium on test+val (1,000), flash-lite on test cross-check + 1,500 train, Helium on the 76 Sonnet-labelled outputs.
cd "$(dirname "$0")/.." || exit 1
python3 run/gemini_label.py data/rg0.jsonl.gz out/ids_helium.txt --work out/fan/helium_a --model gemini-4-helium --thinking low \
  --concurrency 5 --price-in 1.5 --price-out 7.5 --max-usd 2.5 > out/label_helium.log 2>&1 &
python3 run/gemini_label.py data/rg0.jsonl.gz out/ids_lite.txt --work out/fan/lite_a --model gemini-3.5-flash-lite --thinking none \
  --concurrency 6 --price-in 0.30 --price-out 2.50 --max-usd 1 > out/label_lite.log 2>&1 &
wait
python3 run/gemini_label.py data/rg0.jsonl.gz out/ids_pilot_gemini.txt --work out/fan/helium_76 --model gemini-4-helium --thinking low \
  --concurrency 5 --price-in 1.5 --price-out 7.5 --max-usd 1 > out/label_helium76.log 2>&1
echo LABEL_BATCH_A_DONE
