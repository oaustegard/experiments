"""Kaggle T4x2 job: Inkling 2 Mini under Ollama, run.py over a slice of the ContractNLI test split.

Edit OFFSET/N/EXTRA before each push. Outputs land in /kaggle/working (pulled with scripts/kaggle_job.py pull).
"""
import json
import os
import subprocess
import time
import urllib.request

OFFSET, N, WORKERS = 0, 8, 2
TAG = "inkling-2-mini"
EXTRA = {}                      # merged into each request body, e.g. {"reasoning_effort": "low"}
OUT = f"/kaggle/working/test_inkling_{OFFSET}_{N}.jsonl"


def sh(cmd):
    print("$", cmd, flush=True)
    subprocess.run(cmd, shell=True, check=True)


t0 = time.time()
sh("nvidia-smi --query-gpu=name,memory.total --format=csv")
sh("(command -v zstd || (apt-get -qq update && apt-get -qq install -y zstd)) >/dev/null 2>&1; curl -fsSL https://ollama.com/install.sh | sh 2>&1 | tail -3")
env = dict(os.environ, OLLAMA_CONTEXT_LENGTH="20480", OLLAMA_NUM_PARALLEL=str(WORKERS), OLLAMA_KEEP_ALIVE="-1",
           OLLAMA_HOST="127.0.0.1:11434")
log = open("/kaggle/working/ollama.log", "w")
srv = subprocess.Popen(["ollama", "serve"], env=env, stdout=log, stderr=subprocess.STDOUT)
for _ in range(60):
    try:
        urllib.request.urlopen("http://127.0.0.1:11434/api/version", timeout=2); break
    except Exception:
        time.sleep(1)
sh("ollama --version")
sh(f"ollama pull {TAG} 2>&1 | tr '\\r' '\\n' | grep -v -E 'pulling [0-9a-f]+: +[0-9]' | tail -5")
print(f"setup {time.time()-t0:.0f}s", flush=True)
sh("git clone -q --depth 1 --filter=blob:none --sparse https://github.com/oaustegard/experiments /kaggle/tmp/exp"
   " && git -C /kaggle/tmp/exp sparse-checkout set nda-z3-review && git -C /kaggle/tmp/exp log --oneline -1")
sh("pip install -q z3-solver 2>&1 | tail -1")
os.chdir("/kaggle/tmp/exp/nda-z3-review")
sh("./fetch_data.sh >/dev/null")
env2 = dict(os.environ, NDA_EXTRA_BODY=json.dumps(EXTRA))
rc = subprocess.run(["python3", "run.py", "--backend", "openai", "--model", TAG, "--base-url", "http://127.0.0.1:11434/v1",
                     "--split", "test", "--offset", str(OFFSET), "--n", str(N), "--workers", str(WORKERS), "--out", OUT],
                    env=env2).returncode
print("run.py exit", rc, flush=True)
sh("ollama ps; nvidia-smi --query-gpu=memory.used --format=csv")
sh("grep -i -E 'error|offload|layers|ctx|vram' /kaggle/working/ollama.log | tail -15 || true")
print(f"total {time.time()-t0:.0f}s", flush=True)
