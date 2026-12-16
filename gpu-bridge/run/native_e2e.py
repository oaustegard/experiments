#!/usr/bin/env python3
"""End-to-end check of the native runner: gpu_bridge.py -> mockgh.js (bare repo) -> native/runner.py.

Run: python3 native_e2e.py   (works in a scratch dir of its own; needs node, numpy and /home/user/metal-emulator)
Env: GPU_BRIDGE_CLI, METAL_EMULATOR override the defaults.
"""
import json, os, signal, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLI = os.environ.get("GPU_BRIDGE_CLI", "/home/user/claude-workspace/scripts/gpu_bridge.py")
EMU = os.environ.get("METAL_EMULATOR", "/home/user/metal-emulator")
RUNNER = HERE.parent / "native" / "runner.py"
TOKEN = "dummy-token-SECRET-1234"
S = Path(tempfile.mkdtemp(prefix="native-e2e-"))
os.chdir(S)
ENV = {**os.environ, "GPU_BRIDGE_REMOTE": str(S / "bare.git"), "GPU_BRIDGE_REPO": str(S / "clone"), "GPU_BRIDGE_API": "http://127.0.0.1:8766",
       "METAL_EMULATOR": EMU, "PYTHONPATH": EMU}
passed = []


def sh(*args, env=None, check=True, **kw):
    return subprocess.run(args, capture_output=True, text=True, env=env or ENV, check=check, **kw)


def cli(*a, check=True):
    return sh("python3", CLI, *a, check=check)


def git(*a, **kw):
    return sh("git", *a, **kw).stdout


def tree():
    return git("--git-dir", "bare.git", "ls-tree", "-r", "--name-only", "main").split()


def wait(jid, secs=60):
    end = time.time() + secs
    while time.time() < end:
        r = cli("status", jid, check=False)
        if r.returncode != 3:
            return r
        time.sleep(0.5)
    raise AssertionError(f"{jid} did not finish in {secs} s; runner log:\n" + (S / "runner.log").read_text()[-2000:])


def fetch(jid):
    r = cli("fetch", jid, "--out", str(S / f"out-{jid}"), check=False)
    return json.loads(r.stdout)


def ok(n, what):
    passed.append(n)
    print(f"PASS {n}: {what}")


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    try:   # a killed process whose parent is gone may linger as a zombie until init reaps it
        return Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()[0] != "Z"
    except OSError:
        return True


git("init", "-q", "--bare", "-b", "main", "bare.git")
git("clone", "-q", "bare.git", "seed")
(S / "seed" / "README.md").write_text("comms\n")
git("-C", "seed", "add", ".")
git("-C", "seed", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")
git("-C", "seed", "push", "-q", "origin", "HEAD:main")
mock = subprocess.Popen(["node", str(HERE / "mockgh.js"), str(S / "bare.git"), "0"])
runner = None
try:
    time.sleep(1)
    renv = {**ENV, "GPU_BRIDGE_TOKEN": TOKEN, "FOO_API_KEY": "should-be-scrubbed"}
    runner = subprocess.Popen(
        ["python3", str(RUNNER), "--api", "http://127.0.0.1:8766", "--repo", "o/r", "--root", str(S / "root"), "--python", sys.executable,
         "--metal-cmd", f"python3 {EMU}/validation/run_emulator.py", "--poll", "0.4"],
        env=renv, stdout=open(S / "runner.log", "w"), stderr=subprocess.STDOUT)

    # 1. metal job through the emulator, output bytes equal a direct run
    job = Path(EMU) / "validation/jobs/calib/calib_tiny.json"
    cli("submit-metal", str(job), "--id", "m1", "--note", "calib tiny")
    r = wait("m1")
    assert r.returncode == 0, r.stdout
    res = fetch("m1")
    assert res["status"] == "done" and res["kind"] == "metal" and res["device"] and res["sandbox"] == "none", res
    assert res["outputs"]["results"] and res["outputs"]["buffers"]["calib_tiny/1"]["dtype"] == "f32", res["outputs"]
    sh("python3", f"{EMU}/validation/run_emulator.py", "--out", "direct", str(job))
    import numpy as np
    assert np.load(S / "out-m1" / "calib_tiny" / "1.npy").tobytes() == (S / "direct/calib_tiny/1.bin").read_bytes()
    assert (S / "out-m1" / "calib_tiny" / "1.bin").read_bytes() == (S / "direct/calib_tiny/1.bin").read_bytes()
    assert git("--git-dir", "bare.git", "log", "--format=%s", "main").count("gpu-bridge: m1 done") == 1
    ok(1, "metal job ran via run_emulator, fetched bytes equal a direct run")

    # 1b. a whole job directory as one batch; fetch lays it out as metal_run does, so compare.py reads it
    # The int-division probe divides by zero on purpose, so the emulator check refuses the batch
    # and names that job; --no-check submits it anyway.
    ref = cli("submit-metal", f"{EMU}/validation/jobs/probes", "--id", "mb", check=False)
    assert ref.returncode == 1 and "probe_int_div_edge: diagnostic error" in ref.stderr, ref.stderr[-800:]
    cli("submit-metal", f"{EMU}/validation/jobs/probes", "--id", "mb", "--note", "probes batch", "--no-check")
    r = wait("mb")
    assert r.returncode == 0, r.stdout
    res = fetch("mb")
    names = sorted({k.split("/")[0] for k in res["outputs"]["buffers"]})
    assert res["status"] == "done" and len(names) == 3, (res["status"], names)
    sh("python3", f"{EMU}/validation/run_emulator.py", "--out", "direct-mb", f"{EMU}/validation/jobs/probes")
    cmp = subprocess.run(["python3", f"{EMU}/validation/compare.py", str(S / "out-mb"), str(S / "direct-mb"), "--strict", "--jobs", f"{EMU}/validation/jobs/probes"],
                         capture_output=True, text=True)
    assert cmp.returncode == 0 and "3 compared: 3 pass" in cmp.stdout, cmp.stdout + cmp.stderr
    ok("1b", "probes directory as one batch job; compare.py on the fetched result: 3 of 3 pass")

    # 2. out-of-bounds kernel refused by the emulator check
    d = S / "oob"; d.mkdir()
    (d / "oob.metal").write_text("#include <metal_stdlib>\nusing namespace metal;\n"
        "kernel void oob(device float* d [[buffer(0)]], uint t [[thread_position_in_grid]]) { d[t + 1000] = 1.0f; }\n")
    (d / "oob.json").write_text(json.dumps({"format": "metal-job/1", "name": "oob", "source": "oob.metal", "kernel": "oob",
        "dispatch": {"mode": "threads", "grid": [4, 1, 1], "threadgroup": [4, 1, 1]},
        "buffers": {"0": {"fill": "zeros", "bytes": 16}}, "outputs": [{"buffer": 0, "dtype": "f32", "exact": True}]}))
    r = cli("submit-metal", str(d / "oob.json"), "--id", "oob1", check=False)
    assert r.returncode != 0 and "refusing" in r.stderr and "oob1" not in " ".join(tree()), (r.stdout, r.stderr)
    ok(2, "out-of-bounds kernel refused: " + r.stderr.strip().splitlines()[1][:110])

    # 3. python job: .npy + result.json; and a timeout that kills the process group
    (S / "p1.py").write_text("import os, numpy as np, json\nnp.save(os.path.join(os.environ['JOB_OUT'], 'a.npy'), np.arange(5, dtype=np.float32))\n"
        "open(os.path.join(os.environ['JOB_OUT'], 'result.json'), 'w').write(json.dumps({'answer': 42, 'inp': open('x.txt').read()}))\nprint('hello from job')\n")
    (S / "x.txt").write_text("seven")
    cli("submit-py", "p1.py", "--id", "p1", "--input", "x=x.txt")
    assert wait("p1").returncode == 0
    res = fetch("p1")
    assert res["outputs"]["answer"] == 42 and res["outputs"]["inp"] == "seven" and "hello from job" in res["logs"], res
    assert res["kind"] == "python" and res["sandbox"] == "none", res
    assert np.load(S / "out-p1" / "a.npy").tolist() == [0, 1, 2, 3, 4]
    (S / "slow.py").write_text(f"import subprocess, time, os\nc = subprocess.Popen(['sleep', '300'])\n"
        f"open({str(S / 'pids')!r}, 'w').write(f'{{os.getpid()}} {{c.pid}}')\ntime.sleep(300)\n")
    cli("submit-py", "slow.py", "--id", "slow1", "--timeout", "1000")
    r = wait("slow1")
    assert r.returncode == 1
    res = fetch("slow1")
    assert res["error"] == "Timed out after 1000 ms", res
    pids = [int(x) for x in (S / "pids").read_text().split()]
    time.sleep(0.5)
    assert not any(alive(p) for p in pids), pids
    ok(3, "python .npy + result.json fetched; timeout error, script and its child gone")

    # 4. js job and a job aimed elsewhere stay untouched (a later sentinel proves the runner scanned them)
    (S / "job.js").write_text("return {x: 1};")
    cli("submit", "job.js", "--id", "js1")
    (S / "ok.py").write_text("print(1)\n")
    cli("submit-py", "ok.py", "--id", "other1", "--target", "someone-else")
    cli("submit-py", "ok.py", "--id", "sentinel")
    assert wait("sentinel").returncode == 0
    t = tree()
    assert not any(p.startswith(("results/js1", "results/other1")) for p in t), t
    ok(4, "js job (no kind) and a job targeted at someone-else left untouched")

    # 5. claim race: a fresh claim by another tab makes the runner back off
    git("clone", "-q", "bare.git", "racer")
    (S / "racer/jobs/race1").mkdir(parents=True); (S / "racer/results/race1").mkdir(parents=True)
    (S / "racer/jobs/race1/p.py").write_text("print(1)\n")
    (S / "racer/jobs/race1/job.json").write_text(json.dumps({"kind": "python", "script": "p.py", "target": "mac-native", "created": int(time.time() * 1000)}))
    (S / "racer/results/race1/claim.json").write_text(json.dumps({"tab": "other-tab", "name": "x", "at": int(time.time() * 1000)}))
    git("-C", "racer", "add", ".")
    git("-C", "racer", "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "race job and claim")
    git("-C", "racer", "push", "-q", "origin", "HEAD:main")
    time.sleep(3)
    t = tree()
    assert "results/race1/result.json" not in t and "gpu-bridge: race1 done" not in git("--git-dir", "bare.git", "log", "--format=%s", "main")
    assert "race1: taken by tab other-tab" in (S / "runner.log").read_text()
    claim = json.loads(git("--git-dir", "bare.git", "show", "main:results/race1/claim.json"))
    assert claim["tab"] == "other-tab"
    ok(5, "runner backed off a fresh claim by other-tab")

    # 6. env scrubbing
    (S / "env.py").write_text("import os\nfor k, v in sorted(os.environ.items()): print(k, '=', v)\n")
    cli("submit-py", "env.py", "--id", "env1")
    assert wait("env1").returncode == 0
    logs = "\n".join(fetch("env1")["logs"])
    assert "JOB_ID = env1" in logs and "GPU_BRIDGE_TOKEN" not in logs and TOKEN not in logs and "FOO_API_KEY" not in logs, logs
    assert TOKEN not in "".join(git("--git-dir", "bare.git", "log", "-p", "main").splitlines())
    ok(6, "job env: " + ", ".join(l.split(" =")[0] for l in logs.splitlines()))

    # 6b. cancel a running python job from a session: the runner sees cancel.json, kills the process group,
    # commits a cancelled result and wakes the PR of the day the job was submitted
    import urllib.request
    (S / "slow2.py").write_text(f"import subprocess, time, os\nc = subprocess.Popen(['sleep', '300'])\n"
        f"open({str(S / 'pids2')!r}, 'w').write(f'{{os.getpid()}} {{c.pid}}')\ntime.sleep(300)\n")
    sub = json.loads(cli("submit-py", "slow2.py", "--id", "cx1", "--timeout", "120000").stdout)
    for _ in range(60):
        time.sleep(0.5)
        if (S / "pids2").exists() and "results/cx1/claim.json" in tree():
            break
    c = cli("cancel", "cx1", check=False)
    assert c.returncode == 3 and json.loads(c.stdout)["status"] == "cancelling", (c.returncode, c.stdout, c.stderr)
    r = wait("cx1", 30)
    assert r.returncode == 4, (r.returncode, r.stdout)
    res = fetch("cx1")
    assert res["status"] == "cancelled" and res["cancelledWhile"] == "running" and res["cancelledBy"]["via"] == "cli", res
    pids = [int(x) for x in (S / "pids2").read_text().split()]
    time.sleep(0.5)
    assert not any(alive(p) for p in pids), pids
    wakes = json.load(urllib.request.build_opener(urllib.request.ProxyHandler({})).open("http://127.0.0.1:8766/__wakes"))
    assert sub["wakePR"] and any(w["pr"] == sub["wakePR"] and "`cx1` cancelled" in w["body"] for w in wakes), (sub, wakes[-3:])
    ok("6b", f"python job cancelled while running: process group killed, result cancelled, wake on day PR #{sub['wakePR']}")

    # 7. Ctrl-C releases a running job's claim
    (S / "long.py").write_text("import time; time.sleep(300)\n")
    cli("submit-py", "long.py", "--id", "long1", "--timeout", "60000")
    for _ in range(40):
        time.sleep(0.5)
        cli("status", "long1", check=False)
        if "results/long1/claim.json" in tree():
            break
    time.sleep(1)
    runner.send_signal(signal.SIGINT)
    runner.wait(timeout=30)
    t = tree()
    assert "results/long1/claim.json" not in t and "results/long1/result.json" not in t, t
    assert "gpu-bridge: release long1" in git("--git-dir", "bare.git", "log", "--format=%s", "main")
    tabf = [p for p in t if p.startswith("bridge/tabs/native-")]
    assert tabf, t
    last = json.loads(git("--git-dir", "bare.git", "show", f"main:{tabf[0]}"))
    assert (last.get("stopped") or "").startswith("stopped by the user"), last
    ok(7, "SIGINT killed the job, released its claim, and the tab file says the runner stopped")
    print(f"SUMMARY: native e2e {len(passed)} of 9 scenarios passed")
except Exception:
    print("FAIL after scenarios", passed, file=sys.stderr)
    print("--- runner log ---", file=sys.stderr)
    try: print((S / "runner.log").read_text()[-3000:], file=sys.stderr)
    except OSError: pass
    raise
finally:
    if runner and runner.poll() is None:
        runner.kill()
    mock.kill()
