#!/bin/bash
# usage: run_jargon.sh SUITES ; stock-based (j_s_*) and winner-based (j_w_*, winner n15 c0.2 hygiene) variants
cd "$(dirname "$0")"
W="--neighbours 15 --min-cos 0.2 --hygiene"; S="--neighbours 15 --min-cos 0.4"
{
for k in both:jargon.json rows:jargon_rows_only.json alias:jargon_alias_only.json; do n=${k%%:*}; f=${k#*:}
  echo "python3 eval_grid.py --name j_s_$n $S --jargon $f --suites $1 > results/log_j_s_$n.$1.txt 2>&1"
  echo "python3 eval_grid.py --name j_w_$n $W --jargon $f --suites $1 > results/log_j_w_$n.$1.txt 2>&1"
done; } | xargs -P3 -I{} bash -c "{}"
