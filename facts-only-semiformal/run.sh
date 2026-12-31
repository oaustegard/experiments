#!/bin/sh
# usage: run.sh ARM SPLIT REPS OUT   (ARM: best, facts or none)
cd "$(dirname "$0")"; S=/home/user/claude-skills/optimizing-skills/scripts/skill_loop.py
if [ "$1" = none ]; then set -- "$@" "--tasks work/tasks-plain.json"; else set -- "$@" "--skill skills/$1 --tasks work/tasks.json"; fi
exec python3 $S run $5 --split "$2" --reps "$3" --effort low --jobs 5 --grader "python3 $PWD/grade.py" --out "work/$4" \
  --hide /home/user/experiments --hide /home/user/claude-skills --hide /home/user/claude-workspace
