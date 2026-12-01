#!/bin/bash
# Runs detached on a Colab L4: build llama-keep (CUDA), fetch UD-IQ1_S, rebuild the probe's eval items, run eval.
export PATH=/usr/local/cuda/bin:$PATH
cd /content; exec > /content/validate.log 2>&1; set -x
pip install -q transformers==5.24.0 datasets hf_transfer "huggingface_hub[hf_transfer]"
export HF_HUB_ENABLE_HF_TRANSFER=1
python - <<'PY'
from huggingface_hub import snapshot_download, hf_hub_download
snapshot_download("thinkingmachines/Inkling-2-Mini", local_dir="/content/ink", allow_patterns=["*.json","*.jinja","tiktoken/*","tokenizer*"])
print(hf_hub_download("unsloth/Inkling-2-Mini-GGUF", "Inkling-2-Mini-UD-IQ1_S.gguf", local_dir="/content/gguf"))
PY
git clone -q https://github.com/ggml-org/llama.cpp /content/llama.cpp && cd /content/llama.cpp && git checkout -q 1f1e6cb
cp -r /content/llama-keep tools/keep && echo "add_subdirectory(keep)" >> tools/CMakeLists.txt
cmake -B build -DGGML_CUDA=ON -DCMAKE_CUDA_ARCHITECTURES=89 -DLLAMA_CURL=OFF -DBUILD_SHARED_LIBS=OFF -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build build --target llama-keep -j 12 >/dev/null && echo BUILD_OK
cd /content && python - <<'PY'
import json, sys
sys.path.insert(0, "/content")
from transformers import AutoTokenizer
import keep_probe as K
tok = AutoTokenizer.from_pretrained("/content/ink")
items = K.build_items(tok, K.NCAL + K.NEVAL)[K.NCAL:]
with open("/content/items.jsonl", "w") as f:
    for it in items: f.write(json.dumps({"p": it["p"], "r": it["r"]}) + "\n")
print("items", len(items))
import os; os._exit(0)  # a datasets streaming thread otherwise keeps the process alive
PY
./llama.cpp/build/bin/llama-keep -m gguf/Inkling-2-Mini-UD-IQ1_S.gguf --T keep_T_f32.bin --items items.jsonl \
  --static static64.json --static keep_blended_64.json --k 64 -ngl 99 --max-items ${NITEMS:-8} > eval64.json
cat eval64.json; echo VALIDATE_DONE
