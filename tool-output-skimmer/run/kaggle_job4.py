"""Kaggle job 4: does a little in-domain data fix the out-of-domain gap? Two task-disjoint folds of the 150 labelled
Claude Code outputs (CC-Bench). Train on Helium labels from OpenHands runs plus fold X of CC, test on fold Y.
"""
import os, subprocess, sys, tarfile, urllib.request, shutil, time, threading
B = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/tool-output-skimmer/data/"
W = "/kaggle/working"
os.makedirs(f"{W}/w/data", exist_ok=True); os.makedirs(f"{W}/w/out", exist_ok=True); os.chdir(f"{W}/w")
for f, dst in [("subset.jsonl.gz", "data/rg0.jsonl.gz"), ("cc150.jsonl.gz", "data/cc150.jsonl.gz"),
               ("labels_helium_val.jsonl", "out/labels_helium_val.jsonl"), ("labels_helium_train700.jsonl", "out/labels_helium_train700.jsonl"),
               ("labels_cc_foldA.jsonl", "out/labels_cc_foldA.jsonl"), ("labels_cc_foldB.jsonl", "out/labels_cc_foldB.jsonl"),
               ("bundle_run.tgz", "bundle.tgz")]:
    req = urllib.request.Request(B + f, headers={"User-Agent": "tool-output-skimmer-job/1"})   # r2.dev refuses Python-urllib
    with urllib.request.urlopen(req) as r, open(dst, "wb") as fo:
        shutil.copyfileobj(r, fo)
tarfile.open("bundle.tgz").extractall(".")
D = "data/rg0.jsonl.gz,data/cc150.jsonl.gz"
V = "out/labels_helium_val.jsonl"
HA = "out/labels_helium_train700.jsonl,out/labels_helium_val.jsonl"
A, Bf = "out/labels_cc_foldA.jsonl", "out/labels_cc_foldB.jsonl"
E17, E32 = "jhu-clsp/ettin-encoder-17m", "jhu-clsp/ettin-encoder-32m"
ARMS = [  # name, model, train labels, test labels, steps
    ("adaptA_17m", E17, f"{HA},{A}@4", Bf, 900), ("adaptB_17m", E17, f"{HA},{Bf}@4", A, 900),
    ("ccA_only_17m", E17, f"{A}@4", Bf, 300), ("ccB_only_17m", E17, f"{Bf}@4", A, 300),
    ("adaptA_32m", E32, f"{HA},{A}@4", Bf, 900), ("adaptB_32m", E32, f"{HA},{Bf}@4", A, 900),
]


def run(gpu, arms):
    env = {**os.environ, "CUDA_VISIBLE_DEVICES": str(gpu), "TOKENIZERS_PARALLELISM": "false"}
    for name, model, tl, te, steps in arms:
        t0 = time.time()
        cmd = [sys.executable, "run/train.py", "--data", D, "--train-labels", tl, "--val-labels", V, "--test-labels", te,
               "--model", model, "--steps", str(steps), "--eval-every", "100000", "--bs", "8", "--out", f"out/{name}"]
        p = subprocess.run(cmd, env=env, capture_output=True, text=True)
        print(f"[gpu{gpu}] {name} rc={p.returncode} {time.time()-t0:.0f}s {p.stdout.strip().splitlines()[-1][:200] if p.stdout.strip() else ''}", flush=True)
        if p.returncode:
            print(p.stderr[-1500:], flush=True)
        d = f"{W}/out/{name}"; os.makedirs(d, exist_ok=True)
        for f in ("metrics.json", "test_scores.jsonl.gz"):
            if os.path.exists(f"out/{name}/{f}"):
                shutil.copy(f"out/{name}/{f}", d)


ts = [threading.Thread(target=run, args=(g, ARMS[g::2])) for g in (0, 1)]
[t.start() for t in ts]; [t.join() for t in ts]
print("KAGGLE_JOB_DONE", flush=True)
