#!/bin/sh
# Local copy of the weights the page reads from R2, for the run/ checks: web/models/ (gitignored).
#   sh run/fetch_models.sh [BASE_URL]      BASE_URL may be file:///some/folder
set -e
D=$(cd "$(dirname "$0")/.." && pwd)/web/models
B=${1:-https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/pleias-ocr/v2-int8}
B=${B%/}
mkdir -p "$D"
for f in det.onnx orient2_page.onnx orient2_line.onnx route_v2_enc.onnx route_v2_page.onnx rel2.onnx rel2_gemb.npy \
  rec_base.onnx rec_cjk.onnx rec_rtl.onnx rec_world.onnx rec_hw_latin.onnx linenet_v4.onnx \
  math1d_v2_enc.onnx math1d_v2_dec_step_kv.onnx math1d_v2_config.json math1d_v2_vocab.json \
  vocabs.json manifest.json accept_v2.json pregate_v0.json; do
  curl -sSfL -o "$D/$f.part" "$B/$f"
  mv "$D/$f.part" "$D/$f"
done
echo "models in $D"
