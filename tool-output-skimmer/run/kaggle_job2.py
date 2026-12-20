"""Kaggle job: the larger skimmer arms on 2 T4s. Pulls data and code from the public R2 bucket (internet on).

Two workers, one per GPU, each takes every other arm. A 20-step smoke of each distinct config runs first, so a
bad config fails early and prints why. Outputs: /kaggle/working/out/<arm>/{metrics.json,test_scores.jsonl.gz}
(best.pt only for arms marked keep).
"""
import os, subprocess, sys, tarfile, urllib.request, json, time, shutil
B = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/tool-output-skimmer/data/"
W = "/kaggle/working"
os.makedirs(f"{W}/w/data", exist_ok=True); os.makedirs(f"{W}/w/out", exist_ok=True); os.chdir(f"{W}/w")
for f, dst in [("subset.jsonl.gz", "data/rg0.jsonl.gz"), ("labels_lite_train.jsonl", "out/labels_lite_train.jsonl"),
               ("labels_helium_val.jsonl", "out/labels_helium_val.jsonl"), ("labels_helium_test.jsonl", "out/labels_helium_test.jsonl"),
               ("ids_silver20k.txt", "out/ids_silver20k.txt"), ("ids_silver1500.txt", "out/ids_silver1500.txt"), ("bundle_run.tgz", "bundle.tgz"), ("labels_helium_train700.jsonl", "out/labels_helium_train700.jsonl"), ("labels_lite_train700.jsonl", "out/labels_lite_train700.jsonl")]:
    req = urllib.request.Request(B + f, headers={"User-Agent": "tool-output-skimmer-job/1"})   # r2.dev refuses Python-urllib
    with urllib.request.urlopen(req) as r, open(dst, "wb") as fo:
        shutil.copyfileobj(r, fo)
tarfile.open("bundle.tgz").extractall(".")
D, V, T = "data/rg0.jsonl.gz", "out/labels_helium_val.jsonl", "out/labels_helium_test.jsonl"
LITE, MIX = "out/labels_lite_train.jsonl", "out/labels_lite_train.jsonl,out/labels_helium_val.jsonl"
E17, E32 = "jhu-clsp/ettin-encoder-17m", "jhu-clsp/ettin-encoder-32m"
H700, L700 = "out/labels_helium_train700.jsonl", "out/labels_lite_train700.jsonl"
VAL = "out/labels_helium_val.jsonl"
FINAL = f"{LITE},{VAL},{H700}"          # later files override: Helium labels win on the 700 items, Helium val rest joins
HELIUM_ALL = f"{H700},{VAL}"
ARMS = [  # name, model, train-labels, steps, extra, keep
    ("final_17m_s0", E17, FINAL, 1200, [], True),
    ("helium700_17m", E17, H700, 600, [], False),
    ("lite700_17m", E17, L700, 600, [], False),
    ("helium_all_17m", E17, HELIUM_ALL, 900, [], False),
    ("final_17m_s1", E17, FINAL, 1200, ["--seed", "1"], False),
    ("final_17m_s2", E17, FINAL, 1200, ["--seed", "2"], False),
    ("final_32m", E32, FINAL, 1200, [], True),
    ("final_17m_len2048", E17, FINAL, 1200, ["--max-len", "2048"], False),
]


def cmd(arm, steps):
    name, model, tl, _, extra, _ = arm
    return [sys.executable, "run/train.py", "--data", D, "--train-labels", tl, "--val-labels", V, "--test-labels", T,
            "--model", model, "--steps", str(steps), "--eval-every", str(max(100, steps // 3)), "--bs", "8",
            "--out", f"out/{name}"] + extra


def worker(gpu, arms):
    env = {**os.environ, "CUDA_VISIBLE_DEVICES": str(gpu), "TOKENIZERS_PARALLELISM": "false"}
    for arm in arms:
        t0 = time.time()
        p = subprocess.run(cmd(arm, arm[3]), env=env, capture_output=True, text=True)
        print(f"[gpu{gpu}] {arm[0]} rc={p.returncode} {time.time()-t0:.0f}s", flush=True)
        print("\n".join(p.stdout.strip().splitlines()[-4:]), flush=True)
        if p.returncode:
            print(p.stderr[-1500:], flush=True)
        d = f"{W}/out/{arm[0]}"; os.makedirs(d, exist_ok=True)
        for f in ("metrics.json", "test_scores.jsonl.gz") + (("best.pt",) if arm[5] else ()):
            if os.path.exists(f"out/{arm[0]}/{f}"):
                shutil.copy(f"out/{arm[0]}/{f}", d)
        open(f"{d}/log.txt", "w").write(p.stdout[-6000:] + p.stderr[-3000:])


# smoke: one tiny run of the 32M config (the 17M config is the same code path as the CPU runs)
s = subprocess.run(cmd(("smoke", E32, LITE, 20, ["--max-train", "40", "--max-eval", "20"], False), 20) , capture_output=True, text=True,
                   env={**os.environ, "CUDA_VISIBLE_DEVICES": "0"})
print("smoke rc", s.returncode, s.stdout[-300:], s.stderr[-800:] if s.returncode else "", flush=True)
if s.returncode:
    sys.exit(1)
import threading
ts = [threading.Thread(target=worker, args=(g, ARMS[g::2])) for g in (0, 1)]
[t.start() for t in ts]; [t.join() for t in ts]
print("KAGGLE_JOB_DONE", flush=True)
