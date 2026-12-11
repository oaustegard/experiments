#!/bin/sh
# Checks the two benchmarks against each other without a GPU: compiles kernels.metal as C++ and
# runs it on the CPU, runs job.js on SwiftShader through the bridge's local runner, and compares
# every check value. Timings from this run mean nothing. Needs clang++, node and Playwright.
set -e
cd "$(dirname "$0")"
OUT="${TMPDIR:-/tmp}/metal-calib-check"; mkdir -p "$OUT"
MB=1,16 ALU_N=65536 ALU_K=256 ROWS=512 COLS=256
clang++ -std=c++17 -O1 -ffp-contract=off -Wall -Wno-unknown-attributes -Wno-unused-function -I shim -x c++ ref.cpp -o "$OUT/ref"
"$OUT/ref" $MB $ALU_N $ALU_K $ROWS $COLS > "$OUT/ref.json"
printf '{"opts": {"json": {"reps": 2, "nDispatch": 20, "nRound": 5, "megabytes": [%s], "aluN": %s, "aluK": %s, "mvRows": %s, "mvCols": %s, "sweepMB": 1}}}' \
  "$MB" $ALU_N $ALU_K $ROWS $COLS > "$OUT/inputs.json"
node ../../gpu-bridge/run/local.js ../job.js "$OUT" "$OUT/out.json"
python3 compare_checks.py "$OUT/ref.json" "$OUT/out.json"
# SwiftShader has no shader-f16, so the f16 kernels were skipped above. naga (cargo install
# naga-cli) at least validates every kernel, f16 included, when it is on PATH.
if command -v naga >/dev/null; then
  node wgsl_dump.js "$OUT/wgsl"
  for f in "$OUT"/wgsl/*.wgsl; do naga "$f" >/dev/null || { echo "FAIL naga $f"; exit 1; }; done
  echo "naga accepted every WGSL kernel"
else
  echo "naga not found: the f16 WGSL kernels were not validated"
fi
