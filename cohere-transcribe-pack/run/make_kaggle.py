"""Write a self-contained Kaggle script: data.py, then sweep.py split over both T4s.

usage: make_kaggle.py N|all SCHEMES_FILE > job.py
quant.py, data.py and sweep.py are embedded; the kernel installs transformers from git main.
Schemes alternate between GPU 0 and GPU 1, one process each; results land in /kaggle/working/results/sweep.
"""
import base64
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
n = sys.argv[1]
schemes = [l.strip() for l in Path(sys.argv[2]).read_text().splitlines() if l.strip() and not l.startswith("#")]
halves = [";".join(schemes[0::2]), ";".join(schemes[1::2])]
files = {f: base64.b64encode((here / f).read_bytes()).decode() for f in ("quant.py", "data.py", "sweep.py")}
nflag = [] if n == "all" else ["--n", n]
print(f'''import base64, subprocess, sys, os, threading
from pathlib import Path
FILES = {files!r}
run = Path("/kaggle/working/run"); run.mkdir(parents=True, exist_ok=True)
for name, b in FILES.items():
    (run / name).write_bytes(base64.b64decode(b))
def sh(*a, env=None, tag=""):
    print("+", tag, *a, flush=True)
    p = subprocess.Popen(a, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=env)
    for line in p.stdout:
        if "arn" not in line and "Loading weights" not in line: print(tag, line, end="", flush=True)
    if p.wait(): print(tag, "EXIT", p.returncode, flush=True); return p.returncode
    return 0
sh(sys.executable, "-m", "pip", "install", "-q", "git+https://github.com/huggingface/transformers", "soundfile", "librosa")
import torch
print("cuda", torch.cuda.is_available(), torch.cuda.device_count(), flush=True)
if sh(sys.executable, str(run / "data.py")): sys.exit(1)
codes = []
def worker(gpu, schemes):
    env = dict(os.environ, CUDA_VISIBLE_DEVICES=str(gpu))
    codes.append(sh(sys.executable, "-u", str(run / "sweep.py"), "--model", "CohereLabs/cohere-transcribe-2.0-nano",
       "--schemes", schemes, "--batch", "16", "--device", "cuda", *{nflag!r}, env=env, tag=f"[gpu{{gpu}}]"))
ts = [threading.Thread(target=worker, args=(g, s)) for g, s in enumerate({halves!r}) if s]
for t in ts: t.start()
for t in ts: t.join()
import shutil; shutil.rmtree("/kaggle/working/cache", ignore_errors=True); shutil.rmtree(run, ignore_errors=True)
print("JOB_DONE", codes, flush=True)
''')
