#!/bin/sh
# Local copy of the model files the page reads from R2, for the run/ checks: web/models/.
#   sh run/fetch_models.sh
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/web/models
B=https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/indra-tiny/models
mkdir -p "$D"
for f in det.onnx rec.onnx orient.onnx order.onnx tsr_split.onnx tsr_rel.onnx meta.json table_verify.json uexc.json; do
  curl -sSfL -H "Origin: https://austegard.com" -o "$D/$f" "$B/$f"
done
echo "models in $D"
