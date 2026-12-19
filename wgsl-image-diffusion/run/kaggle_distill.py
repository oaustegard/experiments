"""Kaggle job (2x T4): one leg of the student distillation, then FID. Pushed by scripts/kaggle_job.py with
--internet; `run/kaggle_distill.py make` writes the pushed copy with CONFIG filled in.

    python3 run/kaggle_distill.py make OUT.py --sha <commit> --steps 300 --budget 900 --fid-n 1000 [--teacher-fid]
    kaggle_job.py push wid-distill-1 OUT.py --internet [--source wid-distill-0]

What one leg does, printing everything to stdout so `kaggle_job.py logs` shows it live:
  1. code: train/*.py from raw.githubusercontent.com at the pinned commit
  2. data: afhq64.npz from an attached earlier leg, else built from huggan/AFHQv2 (13 parquet shards)
  3. teacher: weights.bin from R2, manifest.json from the same commit
  4. torchrun distill.py on every GPU, resuming from the attached leg's ckpt.pt, until --steps or --budget
  5. FID-n for the student at 1/2/4 steps (GPU 0) and, with --teacher-fid, the teacher (GPU 1) in parallel
Writes to /kaggle/working: afhq64.npz, run/ (ckpt.pt, student_ema.pt, log.jsonl, sample grids),
fidcache/real_stats.npz, fid.jsonl, grids/, summary.json.
"""
CONFIG = {}  # filled in by `make`

import glob  # noqa: E402
import io  # noqa: E402
import json  # noqa: E402
import os  # noqa: E402
import shutil  # noqa: E402
import subprocess  # noqa: E402
import sys  # noqa: E402
import time  # noqa: E402
import urllib.request  # noqa: E402
from pathlib import Path  # noqa: E402

RAW = "https://raw.githubusercontent.com/oaustegard/experiments/{sha}/wgsl-image-diffusion/{path}"
R2 = "https://pub-38421218e82c4d4ba2bc53974c28b55d.r2.dev/models/wgsl-image-diffusion/model/weights.bin"
AFHQ = "https://huggingface.co/datasets/huggan/AFHQv2/resolve/main/data/train-{:05d}-of-00013.parquet"
W = Path("/kaggle/working")
CODE = Path("/tmp/code")
T0 = time.time()


def say(*a):
    print(f"[{time.time() - T0:7.0f}s]", *a, flush=True)


def run(cmd, env=None, prefix=""):
    """Run a command with its output streamed to our stdout; return the exit code."""
    say("$", " ".join(map(str, cmd)))
    p = subprocess.Popen(list(map(str, cmd)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                         env={**os.environ, **(env or {})})
    for line in p.stdout:
        print(prefix + line, end="", flush=True)
    p.wait()
    say(f"exit {p.returncode}: {cmd[1] if len(cmd) > 1 else cmd[0]}")
    return p.returncode


def fetch(url, dest):
    for i in range(4):
        try:
            # Cloudflare (R2's r2.dev) answers 403 to Python-urllib's default User-Agent
            req = urllib.request.Request(url, headers={"User-Agent": "wid-distill/1.0"})
            with urllib.request.urlopen(req, timeout=600) as r:
                Path(dest).write_bytes(r.read())
            return
        except Exception as e:  # noqa: BLE001
            say(f"fetch {url} failed ({e}), retry {i + 1}")
            time.sleep(5 * (i + 1))
    raise RuntimeError(f"could not fetch {url}")


def _shrink(b):
    from PIL import Image
    im = Image.open(io.BytesIO(b)).convert("RGB")
    import numpy as np
    return np.asarray(im.resize((64, 64), Image.LANCZOS))


def _shrink2(b):
    from PIL import Image
    im = Image.open(io.BytesIO(b)).convert("RGB")
    import numpy as np
    return np.asarray(im.resize((64, 64), Image.LANCZOS)), np.asarray(im.resize((256, 256), Image.LANCZOS))


def build_data(dest, with256=False):
    import numpy as np
    import pyarrow.parquet as pq
    from concurrent.futures import ProcessPoolExecutor
    xs, x256, ys = [], [], []
    with ProcessPoolExecutor(os.cpu_count()) as ex:
        for k in range(13):
            req = urllib.request.Request(AFHQ.format(k), headers={"User-Agent": "wid-distill/1.0"})
            raw = urllib.request.urlopen(req, timeout=900).read()
            tab = pq.read_table(io.BytesIO(raw)).to_pydict()
            if with256:
                for a, b in ex.map(_shrink2, [d["bytes"] for d in tab["image"]], chunksize=32):
                    xs.append(a); x256.append(b)
            else:
                xs += list(ex.map(_shrink, [d["bytes"] for d in tab["image"]], chunksize=32))
            ys += tab["label"]
            say(f"shard {k}: {len(ys)} images")
    extra = {"s256": np.stack(x256)} if with256 else {}
    np.savez(dest, s64=np.stack(xs), y=np.array(ys, np.int64), **extra)


def main():
    C = CONFIG
    say("config", json.dumps(C))
    subprocess.run(["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv"])
    import torch
    ngpu = torch.cuda.device_count()
    say(f"torch {torch.__version__}, {ngpu} GPUs, {os.cpu_count()} CPUs")
    run([sys.executable, "-m", "pip", "install", "-q", "clean-fid"])

    CODE.mkdir(parents=True, exist_ok=True)
    for f in ("model.py", "train.py", "eval.py", "export.py", "distill.py", "fid_distill.py", "upsample.py"):
        fetch(RAW.format(sha=C["sha"], path=f"train/{f}"), CODE / f)
    tdir = Path("/tmp/teacher")
    tdir.mkdir(exist_ok=True)
    fetch(RAW.format(sha=C["sha"], path="web/model/manifest.json"), tdir / "manifest.json")
    fetch(R2, tdir / "weights.bin")
    say("code and teacher ready", (tdir / "weights.bin").stat().st_size)

    prev = sorted(glob.glob("/kaggle/input/*/"))
    say("inputs", prev)

    def find(name):
        for d in prev:
            hits = glob.glob(os.path.join(d, "**", name), recursive=True)
            if hits:
                return Path(hits[0])
        return None

    if C.get("task") == "upsample":
        return upsample(C, find, ngpu)
    data = W / "afhq64.npz"
    src = find("afhq64.npz")
    if src:
        shutil.copy(src, data)
    else:
        build_data(data)
    say("data ready", data.stat().st_size)

    cache = W / "fidcache"
    rs = find("real_stats.npz")
    if rs:
        cache.mkdir(exist_ok=True)
        shutil.copy(rs, cache / "real_stats.npz")

    out = W / "run"
    out.mkdir(exist_ok=True)
    ck = find("ckpt.pt")
    oldlog = find("log.jsonl")
    if oldlog:
        shutil.copy(oldlog, out / "log.jsonl")
    summary = {"config": C, "resumed_from": str(ck) if ck else None, "gpus": ngpu}
    if C.get("train", True):
        args = ["--teacher", tdir, "--data", data, "--out", out, "--steps", C["steps"],
                "--time-budget", C["budget"], *C.get("args", [])]
        if ck:
            args += ["--resume", ck]
        t = time.time()
        if ngpu > 1:
            rc = run(["torchrun", "--standalone", f"--nproc_per_node={ngpu}", CODE / "distill.py", *args])
        else:
            rc = run([sys.executable, CODE / "distill.py", *args])
        summary["train_rc"], summary["train_s"] = rc, time.time() - t
        if rc != 0:
            (W / "summary.json").write_text(json.dumps(summary, indent=1))
            raise SystemExit(rc)
    elif ck:
        out.mkdir(exist_ok=True)
        shutil.copy(ck, out / "ckpt.pt")

    if C.get("fid_n"):
        fid = [sys.executable, CODE / "fid_distill.py", "--data", data, "--cache", cache, "--out", W / "fid.jsonl",
               "--n", C["fid_n"], "--grids", W / "grids", "--label", C.get("label", "")]
        t = time.time()
        run(fid + ["--real-only", "--work", "/tmp/fid0"], env={"CUDA_VISIBLE_DEVICES": "0"})
        procs = []
        stu = out / "ckpt.pt"
        if stu.exists() and C.get("student_fid", True):
            procs.append(subprocess.Popen(list(map(str, fid + ["--student", stu, "--student-steps", "1,2,4",
                                                               "--work", "/tmp/fid1"])),
                                          env={**os.environ, "CUDA_VISIBLE_DEVICES": "0"}))
        if C.get("teacher_fid"):
            procs.append(subprocess.Popen(list(map(str, fid + ["--teacher", tdir, "--teacher-configs",
                                                               C["teacher_fid"], "--work", "/tmp/fid2"])),
                                          env={**os.environ, "CUDA_VISIBLE_DEVICES": str(min(1, ngpu - 1))}))
        summary["fid_rc"] = [p.wait() for p in procs]
        summary["fid_s"] = time.time() - t
        if (W / "fid.jsonl").exists():
            summary["fid"] = [json.loads(x) for x in (W / "fid.jsonl").read_text().splitlines()]
    summary["total_s"] = time.time() - T0
    (W / "summary.json").write_text(json.dumps(summary, indent=1))
    say("SUMMARY", json.dumps(summary))


def upsample(C, find, ngpu):
    """The 64->256 upsampler leg: data with 256x256 targets, then upsample.py on every GPU."""
    run([sys.executable, "-m", "pip", "install", "-q", "lpips"])
    data = W / "afhq256.npz"
    src = find("afhq256.npz")
    if src:
        shutil.copy(src, data)
    else:
        build_data(data, with256=True)
    say("data ready", data.stat().st_size)
    if C.get("arms"):
        return upsample_arms(C, data)
    out = W / "uprun"
    out.mkdir(exist_ok=True)
    ck = find("ckpt.pt") if find("up_ema.pt") else None
    oldlog = find("log.jsonl")
    if ck and oldlog:
        shutil.copy(oldlog, out / "log.jsonl")
    args = ["--data", data, "--out", out, "--steps", C["steps"], "--time-budget", C["budget"], *C.get("args", [])]
    stu = find("student_ema.pt")
    if stu:
        args += ["--student", stu]
    if ck:
        args += ["--resume", ck]
    if ngpu > 1:
        rc = run(["torchrun", "--standalone", f"--nproc_per_node={ngpu}", CODE / "upsample.py", *args])
    else:
        rc = run([sys.executable, CODE / "upsample.py", *args])
    summary = {"config": C, "resumed_from": str(ck) if ck else None, "student": str(stu) if stu else None,
               "rc": rc, "total_s": time.time() - T0}
    if (out / "eval.json").exists():
        summary["eval"] = json.loads((out / "eval.json").read_text())
    (W / "summary.json").write_text(json.dumps(summary, indent=1))
    say("SUMMARY", json.dumps(summary))
    if rc != 0:
        raise SystemExit(rc)


def upsample_arms(C, data):
    """A/B: one upsample.py process per GPU, each from scratch with the shared args plus its own, run at once."""
    procs = []
    for i, arm in enumerate(C["arms"]):
        out = W / f"uprun_{arm['label']}"
        out.mkdir(exist_ok=True)
        args = ["--data", data, "--out", out, "--steps", C["steps"], "--time-budget", C["budget"],
                *C.get("args", []), *arm["args"]]
        env = {**os.environ, "CUDA_VISIBLE_DEVICES": str(i)}
        f = open(W / f"arm_{arm['label']}.log", "w")  # noqa: SIM115 -- closed after wait
        say("arm", arm["label"], "GPU", i, " ".join(map(str, args)))
        procs.append((arm, out, f, subprocess.Popen([sys.executable, "-u", CODE / "upsample.py", *map(str, args)],
                                                     env=env, stdout=f, stderr=subprocess.STDOUT)))
    while any(p.poll() is None for *_, p in procs):
        time.sleep(60)
        for arm, out, f, p in procs:
            lg = out / "log.jsonl"
            if lg.exists():
                last = lg.read_text().strip().splitlines()[-1:]
                say(arm["label"], last[0][:300] if last else "")
    summary = {"config": C, "total_s": time.time() - T0, "arms": {}}
    for arm, out, f, p in procs:
        f.close()
        r = {"rc": p.returncode}
        if (out / "eval.json").exists():
            r["eval"] = json.loads((out / "eval.json").read_text())
        summary["arms"][arm["label"]] = r
        if p.returncode != 0:
            say("arm", arm["label"], "failed; tail:", (W / f"arm_{arm['label']}.log").read_text()[-3000:])
    (W / "summary.json").write_text(json.dumps(summary, indent=1))
    say("SUMMARY", json.dumps(summary))


def make(argv):
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--sha", required=True)
    ap.add_argument("--steps", type=int, default=300)
    ap.add_argument("--budget", type=int, default=900, help="training seconds")
    ap.add_argument("--fid-n", type=int, default=1000)
    ap.add_argument("--teacher-fid", default=None, help="cfg:steps list, e.g. 1.5:24")
    ap.add_argument("--no-train", action="store_true")
    ap.add_argument("--no-student-fid", action="store_true")
    ap.add_argument("--label", default="")
    ap.add_argument("--args", default="", help="extra distill.py / upsample.py args, one string")
    ap.add_argument("--task", default="distill", choices=["distill", "upsample"])
    ap.add_argument("--arm", action="append", default=[], help="upsample A/B: LABEL=ARGS, one per GPU")
    a = ap.parse_args(argv)
    cfg = {"sha": a.sha, "steps": a.steps, "budget": a.budget, "fid_n": a.fid_n, "teacher_fid": a.teacher_fid,
           "train": not a.no_train, "student_fid": not a.no_student_fid, "label": a.label,
           "args": a.args.split(), "task": a.task}
    if a.arm:
        cfg["arms"] = [{"label": x.split("=", 1)[0], "args": x.split("=", 1)[1].split()} for x in a.arm]
    src = Path(__file__).read_text()
    src = src.replace("CONFIG = {}  # filled in by `make`", f"CONFIG = {cfg!r}", 1)
    Path(a.out).write_text(src)
    print(json.dumps(cfg))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "make":
        make(sys.argv[2:])
    else:
        main()
