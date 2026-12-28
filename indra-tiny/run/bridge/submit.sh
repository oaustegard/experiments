#!/bin/sh
# Send run/bridge/job.js (or run/bridge/$JOB) to the GPU bridge with the page sources, models and reference pages.
#   sh run/bridge/submit.sh REF_DIR JOB_ID [TARGET]     (run from the claude-workspace checkout)
#   JOB=deskew_job.js sh run/bridge/submit.sh ...        the deskew stage on the GPU against in JS
# REF_DIR is run/ref.py's output: <page>.u8 (8-bit gray) and <page>.json (w, h, reference page).
set -e
REF=$1; ID=$2; TARGET=${3:-Mac}
HERE=$(cd "$(dirname "$0")/../.." && pwd); M=$HERE/web/models; T=$(mktemp -d)
python3 - "$HERE/web" "$REF" "$T" <<'PY'
import json, sys, pathlib
web, ref, out = map(pathlib.Path, sys.argv[1:])
json.dump({p.relative_to(web).as_posix(): p.read_text() for p in web.rglob("*.js") if p.name != "app.js"}, open(out / "src.json", "w"))
json.dump({p.stem: {k: json.load(open(p))[k] for k in ("w", "h")} for p in sorted(ref.glob("*.json")) if not p.name.endswith(".js.json")}, open(out / "pages.json", "w"))
PY
args=""; for f in "$REF"/*.u8; do n=$(basename "$f" .u8); args="$args --input p_$n=$f:u8"; done
for m in det rec orient order tsr_split tsr_rel; do args="$args --input $m=$M/$m.onnx:u8"; done
python3 scripts/gpu_bridge.py submit "$HERE/run/bridge/${JOB:-job.js}" --id "$ID" --target "$TARGET" --timeout 900000 \
  --note "Indra Tiny WGSL pipeline on the reference pages" \
  --input src="$T/src.json:u8" --input pages=@"$(cat "$T/pages.json")" \
  --input meta="$M/meta.json:u8" --input verify="$M/table_verify.json:u8" --input uexc="$M/uexc.json:u8" $args
