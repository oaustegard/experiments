#!/bin/sh
# Fetch the skimmer weights from R2 into out/models/ (kept out of git).
set -e
cd "$(dirname "$0")/.."; mkdir -p out/models
B=https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/tool-output-skimmer
for f in skimmer-17m/model_int8.onnx skimmer-17m/model_fp32.onnx skimmer-17m/best.pt skimmer-32m/best.pt; do
  mkdir -p out/models/$(dirname $f); curl -sSf -A tool-output-skimmer/1 -o out/models/$f $B/$f
done
ls -la out/models/*
