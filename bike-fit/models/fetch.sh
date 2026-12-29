#!/bin/sh
# The joint model that the page loads (27.9 MB), for local tests. export_fp16.py makes it from OpenMMLab's ONNX release.
cd "$(dirname "$0")" && curl -fLO https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/bike-fit/rtmpose-m-halpe26-256x192-fp16.onnx
