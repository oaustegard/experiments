#!/bin/bash
# Compile every candidate against harness/main.swift and print one JSON line per file:
#   {"set":..., "file":..., "status": "ok"|"compile_error"|"runtime_error", "core":"a/b", "edge":"a/b"}
# Usage: ./run_candidates.sh [candidate-dir ...]      (default: every directory under candidates/)
# Build products go to $OUT (default $TMPDIR/splitter-build); the module cache is kept there too, because a
# sandboxed swiftc cannot write its default cache under /var/folders.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${OUT:-${TMPDIR:-/tmp}/splitter-build}"
mkdir -p "$OUT/mc"
if [ $# -gt 0 ]; then SETS=("$@"); else SETS=("$HERE"/candidates/*/); fi
for dir in "${SETS[@]}"; do
  set_name="$(basename "$dir")"
  for f in "$dir"/*.swift; do
    name="$(basename "$f" .swift)"
    bin="$OUT/${set_name}__${name}"
    if swiftc -module-cache-path "$OUT/mc" -o "$bin" "$f" "$HERE/harness/main.swift" 2>"$bin.err"; then
      line="$(perl -e 'alarm 10; exec @ARGV' "$bin" 2>&1 | grep '^core ')"
      if [ -n "$line" ]; then
        core="$(echo "$line" | sed -E 's/^core ([0-9]+\/[0-9]+) edge.*/\1/')"
        edge="$(echo "$line" | sed -E 's/.*edge ([0-9]+\/[0-9]+).*/\1/')"
        echo "{\"set\":\"$set_name\",\"file\":\"$name.swift\",\"status\":\"ok\",\"core\":\"$core\",\"edge\":\"$edge\"}"
      else
        echo "{\"set\":\"$set_name\",\"file\":\"$name.swift\",\"status\":\"runtime_error\",\"core\":null,\"edge\":null}"
      fi
    else
      echo "{\"set\":\"$set_name\",\"file\":\"$name.swift\",\"status\":\"compile_error\",\"core\":null,\"edge\":null}"
    fi
  done
done
