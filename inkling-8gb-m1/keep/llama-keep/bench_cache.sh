#!/bin/bash
# Prefix-cache benchmark for llama-keep on the 8 GB M1. Run from Terminal with the Claude app quit.
# Saves the 452-token cache_prefix.txt once (state + expert counts), then for each question compares
# a one-shot prefill of prefix+question against loading the cached prefix and prefilling only the
# question, with the suffix dense or masked by the kept set predicted from the prefix's counts.
# Usage: ./bench_cache.sh [k ...]   (default: 64). QS="cache_q1 cache_q2" picks the questions.
# Results append to bench_cache.log in $INKLING_DIR.
cd "${INKLING_DIR:-$HOME/Projects/inkling}"  # holds models/ and llama.cpp-keep/ (llama.cpp at 1f1e6cb with tools/keep)
KS=${@:-64}
QS=${QS:-cache_q1 cache_q2}
P=llama.cpp-keep/tools/keep
B=(llama.cpp-keep/build/bin/llama-keep -m models/Inkling-2-Mini-UD-IQ1_S.gguf
   --T "$HOME/Projects/experiments/inkling-8gb-m1/keep/results/keep_T_f32.bin" -t 4 -n 256)
LOG=bench_cache.log
mkdir -p cache
pageins() { vm_stat | awk '/Pageins/ {gsub("\\.","",$2); print $2}'; }
run() {
  local tag=$1; shift
  local p0; p0=$(pageins)
  "${B[@]}" "$@" > "cache-out-$tag.txt" 2> "cache-err-$tag.txt"
  echo "[$tag] exit=$?"
  grep -E 'KEEP (saved|prefix)|KEEP k=|failed' "cache-err-$tag.txt"
  echo "  SSD page-ins: $(( ($(pageins) - p0) * 16 / 1024 )) MB"
}
{
  echo "##### $(date '+%F %T')  k = $KS  questions = $QS"
  top -l 1 | grep PhysMem
  run save --k 64 --prompt-file $P/cache_prefix.txt --save-prefix cache/review.state
  for q in $QS; do
    for k in $KS; do
      run "k$k-$q-full"   --k "$k" --prompt-file "$P/${q/cache_/cache_full_}.txt"
      run "k$k-$q-dense"  --k "$k" --prompt-file "$P/$q.txt" --load-prefix cache/review.state --suffix-mode dense
      run "k$k-$q-masked" --k "$k" --prompt-file "$P/$q.txt" --load-prefix cache/review.state --suffix-mode masked
    done
  done
  top -l 1 | grep PhysMem
} 2>&1 | tee -a "$LOG"
