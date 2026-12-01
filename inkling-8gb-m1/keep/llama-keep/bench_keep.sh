#!/bin/bash
# KEEP decode benchmark on the 8 GB M1. Run from Terminal with the Claude app quit.
# Usage: ./bench_keep.sh [k ...]                        default: 0 32 48 64, no evict, no prefetch
#        EVICT="none dontneed" ./bench_keep.sh 64        each k under each evict mode
#        PREFETCH="none seq ahead both" ./bench_keep.sh 64 48
#        PROMPT="prompt_fib prompt_mid prompt_long" ./bench_keep.sh 0 64   prompts in llama.cpp-keep/tools/keep/
# Evict modes: none | dontneed | invalidate. Prefetch modes: none | seq | ahead | both (see keep.cpp).
# Results append to bench_keep.log.
cd "${INKLING_DIR:-$HOME/Projects/inkling}"  # holds models/ and llama.cpp-keep/ (llama.cpp at 1f1e6cb with tools/keep)
KS=${@:-0 32 48 64}
EVICTS=${EVICT:-none}
PREFETCHES=${PREFETCH:-none}
PROMPTS=${PROMPT:-prompt_fib}
LOG=bench_keep.log
{
  echo "##### $(date '+%F %T')  k = $KS  evict = $EVICTS  prefetch = $PREFETCHES  prompt = $PROMPTS"
  top -l 1 | grep PhysMem
  for pr in $PROMPTS; do
  for pf in $PREFETCHES; do
    for ev in $EVICTS; do
      for k in $KS; do
        tag="k$k-$ev-pf$pf-$pr"
        p0=$(vm_stat | awk '/Pageins/ {gsub("\\.","",$2); print $2}')
        llama.cpp-keep/build/bin/llama-keep -m models/Inkling-2-Mini-UD-IQ1_S.gguf \
          --T "$HOME/Projects/experiments/inkling-8gb-m1/keep/results/keep_T_f32.bin" \
          --prompt-file "llama.cpp-keep/tools/keep/$pr.txt" --k "$k" -n 256 -t 4 \
          --evict "$ev" --prefetch "$pf" \
          > "bench-out-$tag.txt" 2> "bench-err-$tag.txt"
        p1=$(vm_stat | awk '/Pageins/ {gsub("\\.","",$2); print $2}')
        echo "[$tag]"
        grep -E '^evict|KEEP k=' "bench-err-$tag.txt"
        echo "  SSD page-ins: $(( (p1 - p0) * 16 / 1024 )) MB"
      done
    done
  done
  done
  top -l 1 | grep PhysMem
} 2>&1 | tee -a "$LOG"
