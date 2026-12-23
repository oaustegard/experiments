#!/bin/bash
# batch.sh SPLIT ARM SKILLDIR REPS MODEL EFFORT  -> all six hard tasks
S=$(cd "$(dirname "$0")" && pwd); export MODEL=$5 EFF=$6
for r in $4; do for t in model rota lanes venn deck draw; do $S/run.sh $1 $t $2 $r $3 & done; done; wait
