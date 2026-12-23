"""One GPU session, many tuning rounds: vLLM and the tasks stay loaded and each round file is one variant of the agent.

Runs on a Colab VM (scripts/colab_job.py in claude-workspace) or any Linux box with a GPU and root. It reads tasks.json next
to itself, then runs rounds/*.json in name order as they arrive (climb.py writes them) until rounds/STOP or IDLE_S without one.
A round's lanes run lane_agent.py unchanged against vLLM and are graded by hidden tests the lanes cannot read.
"""
import glob, json, os, re, shutil, subprocess, sys, threading, time, traceback, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
CFG = json.load(open(f"{HERE}/tasks.json"))
OUT, W, IDLE_S = f"{HERE}/out", "/tmp/w", int(os.environ.get("CLIMB_IDLE_S", "1200"))
T0 = time.time()
LOCK = threading.Lock()


def say(*a):
    with LOCK:
        print(f"[{time.time() - T0:6.0f}s]", *a, flush=True)


def sh(cmd, check=True, timeout=3600, **kw):
    r = subprocess.run(["bash", "-c", cmd], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors="replace",
                       timeout=timeout, **kw)
    if check and r.returncode:
        raise RuntimeError(f"{cmd[:200]}\n{r.stdout[-3000:]}")
    return r


def get_tasks():
    sh("curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh")
    sh("curl -sfL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1")
    os.environ["UV_PYTHON_INSTALL_DIR"] = "/opt/uvpy"
    sh(f"rm -rf {W}/base {W}/check /opt/env")       # a restarted job sets the tasks up again
    for t in CFG["tasks"]:
        base = f"{W}/base/{t['id']}"
        os.makedirs(base)
        sh(f"cd {base} && git init -q && git fetch -q --depth 1 {t['repo']} {t['commit']} && git checkout -q FETCH_HEAD")
        if t.get("sparse"):
            sh(f"cd {base} && ls | grep -v -x -E '{t['sparse']}' | xargs rm -rf")
        if t.get("setup"):
            sh(f"uv venv -q -p {t['python']} /opt/env/{t['id']}")
            sh(t["setup"].format(dir=base, py=f"/opt/env/{t['id']}/bin/python"), cwd=base)
        # one commit, no history: nothing for a lane to look the answer up in
        sh(f"cd {base} && rm -rf .git && git init -q && git add -A && git -c user.email=a@a -c user.name=a commit -qm base")
        for name, patch in (("base", None), ("gold", t.get("gold"))):
            if t.get("gold") or name == "base":
                d = f"{W}/check/{t['id']}-{name}"
                sh(f"mkdir -p {W}/check && cp -r {base} {d}")
                if patch:
                    apply(d, patch)
                ok, why = grade(t, d)
                say("task", t["id"], name, "PASS" if ok else "FAIL", why[-160:].replace("\n", " | "))


def apply(d, patch):
    p = d + ".patch"; open(p, "w").write(patch)
    sh(f"cd {d} && git apply -v {p}")


def grade(t, d):
    if t.get("test_patch"):
        files = re.findall(r"^\+\+\+ b/(.+)$", t["test_patch"], re.M)
        sh(f"cd {d} && git checkout -q HEAD -- {' '.join(files)}", check=False)
        apply(d, t["test_patch"])
    r = sh(t["check"].format(dir=d, py=f"/opt/env/{t['id']}/bin/python"), check=False, timeout=600, cwd=d,
           env=os.environ | {"PYTHONPATH": f"{d}/src:{d}"})
    return r.returncode == 0, r.stdout


# ---------------------------------------------------------------- the model
MODEL, PARSER = "/opt/w4a16", "/opt/nano_v3_reasoning_parser.py"
SERVER = {"proc": None, "extra": None}


def get_vllm():
    sh("curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh")
    sh("[ -x /opt/vllm/bin/vllm ] || (uv venv -q -p 3.12 /opt/vllm && uv pip install -q --python /opt/vllm/bin/python 'vllm==0.35.0' huggingface_hub hf_transfer)")
    say("vllm installed")
    sh("HF_HUB_ENABLE_HF_TRANSFER=1 /opt/vllm/bin/python -c \"from huggingface_hub import snapshot_download as d, hf_hub_download as f; import shutil; "
       f"d('{CFG['weights']}', local_dir='{MODEL}', ignore_patterns=['*.py']); "
       f"shutil.copy(f('nvidia/Nemotron-Labs-Cascade-3-30B-A3B', 'scripts/nano_v3_reasoning_parser.py'), '{PARSER}')\"")
    say("weights downloaded")


def serve(extra):
    """Start vLLM with a round's extra arguments, unless the running one already has them."""
    if SERVER["proc"] and SERVER["extra"] == extra and SERVER["proc"].poll() is None:
        return
    if SERVER["proc"] and SERVER["proc"].poll() is None:
        os.killpg(SERVER["proc"].pid, 15); SERVER["proc"].wait(120)
    # a server left by an earlier job would answer the health check and hold the GPU; [v] keeps the shell from matching itself
    sh("pkill -9 -f '[v]llm serve'; pkill -9 -f '[V]LLM::'; sleep 3", check=False)
    t = time.time()
    log = open(f"{HERE}/vllm.log", "w")
    args = [x.replace("@MODEL@", MODEL).replace("@PARSER@", PARSER) for x in CFG["serve"]] + extra
    SERVER["proc"] = subprocess.Popen(["/opt/vllm/bin/vllm", *args], stdout=log, stderr=subprocess.STDOUT, start_new_session=True,
                                      env=os.environ | {"VLLM_USE_DEEP_GEMM": "0", "PATH": "/opt/vllm/bin:" + os.environ["PATH"]})
    SERVER["extra"] = extra
    while time.time() - t < 1500:
        if SERVER["proc"].poll() is not None:
            raise RuntimeError("vLLM ended: " + open(f"{HERE}/vllm.log").read()[-3000:])
        try:
            if urllib.request.urlopen("http://127.0.0.1:8000/health", timeout=5).status == 200:
                break
        except OSError:
            pass
        time.sleep(2)
    text = open(f"{HERE}/vllm.log").read()
    say(f"server up after {time.time() - t:.0f} s with {extra};", *re.findall(r"GPU KV cache size: [\d,]+ tokens", text)[-1:])


def metric(name):
    text = urllib.request.urlopen("http://127.0.0.1:8000/metrics", timeout=20).read().decode()
    return sum(float(x) for x in re.findall(rf"^{re.escape(name)}(?:{{[^}}]*}})? (\S+)$", text, re.M))


# ---------------------------------------------------------------- lanes
def run_lane(rnd, t, arm, slot, rep):
    rid = f"{t['id']}--{arm['name']}-{rep}"; user = f"u{slot}"; d = f"/home/{user}/{t['id']}"; out_dir = f"{OUT}/{rnd['name']}"
    sh(f"pkill -9 -u {user}; rm -rf /home/{user}; mkdir -p /home/{user} && chmod 700 /home/{user} && cp -r {W}/base/{t['id']} {d} && chown -R {user} /home/{user}", check=False)
    env = {"HOME": f"/home/{user}", "PATH": f"/opt/env/{t['id']}/bin:/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "PYTHONPATH": f"{d}/src:{d}",
           "TMPDIR": f"/home/{user}", "LANE_AGENT_URL": "http://127.0.0.1:8000/v1/chat/completions", "LANE_AGENT_CONTEXT": str(CFG["ctx"]), **arm.get("env", {})}
    task = CFG["reports"][t["id"]]
    cmd = ["/usr/sbin/runuser", "-u", user, "--", f"/opt/env/{t['id']}/bin/python", f"/opt/agents/{rnd['name']}/lane_agent.py",
           *arm["args"], "--task", task, rnd["prompt"].replace("@TASK@", task)]
    t0 = time.time()
    p = subprocess.Popen(cmd, cwd=d, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace", start_new_session=True)
    try:
        out, err = p.communicate(timeout=rnd["limit_s"]); end = "ended"
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, 9); out, err = p.communicate(); end = "limit"
    wall = time.time() - t0
    ev = [json.loads(x) for x in out.splitlines() if x.startswith("{") and x.endswith("}")]
    said = [e["message"] for e in ev if e["type"] == "message_end"]
    turns = [m for m in said if m.get("usage")]
    diff = ""
    try:
        diff = sh(f"cd {d} && git -c safe.directory='*' add -A && git -c safe.directory='*' diff --cached HEAD").stdout
        g = f"{W}/check/{rnd['name']}-{rid}"; sh(f"rm -rf {g} && cp -r {W}/base/{t['id']} {g}")
        if diff.strip():
            apply(g, diff)
        ok, why = grade(t, g)
        sh(f"rm -rf {g} {g}.patch")
    except Exception as e:
        ok, why = False, repr(e)[-1500:]
    res = {"id": rid, "round": rnd["name"], "task": t["id"], "arm": arm["name"], "rep": rep, "pass": ok, "end": end, "wall_s": round(wall, 1),
           "turns": len(turns), "tokens": sum(m["usage"]["output"] for m in turns), "fork": next((e for e in ev if e["type"] == "fork"), None),
           "think_chars": sum(len(c["thinking"]) for m in turns for c in m["content"] if c["type"] == "thinking"),
           "why": why[-1200:], "diff": diff[:40000], "stderr": err[-800:]}
    for name, text in ((f"{rid}.jsonl", out), (f"{rid}.json", json.dumps(res))):
        with open(f"{out_dir}/{name}.tmp", "w") as f:
            f.write(text)
        os.rename(f"{out_dir}/{name}.tmp", f"{out_dir}/{name}")
    k = res["fork"]
    say("RESULT", rnd["name"], rid, "PASS" if ok else "FAIL", end, f"{wall:.0f}s", res["turns"], "turns", res["tokens"], "tokens",
        f"fork {k['rows']} settled {k.get('settled')}" if k else "", "" if ok else why[-140:].replace("\n", " | "), err[-200:])
    return res


def run_round(rnd):
    os.makedirs(f"{OUT}/{rnd['name']}", exist_ok=True); os.makedirs(f"/opt/agents/{rnd['name']}", exist_ok=True)
    for f, text in rnd["agent"].items():
        open(f"/opt/agents/{rnd['name']}/{f}", "w").write(text)
    sh("chmod -R a+rX /opt/agents")
    serve(rnd.get("serve", []))
    for arm in rnd["arms"]:
        jobs = [(t, r) for r in range(arm.get("reps", 1)) for t in CFG["tasks"] if not rnd.get("tasks") or t["id"] in rnd["tasks"]]
        free, cv, res, ts = list(range(arm.get("lanes", 8))), threading.Condition(), [], []
        t0, made = time.time(), metric("vllm:generation_tokens_total")

        def go(t, r, slot):
            try:
                res.append(run_lane(rnd, t, arm, slot, r))
            except Exception:
                say("lane error", t["id"], traceback.format_exc()[-600:])
            finally:
                with cv:
                    free.append(slot); cv.notify()

        for t, r in jobs:
            with cv:
                while not free:
                    cv.wait()
                slot = free.pop(0)
            x = threading.Thread(target=go, args=(t, r, slot)); x.start(); ts.append(x)
        for x in ts:
            x.join()
        wall, made = time.time() - t0, metric("vllm:generation_tokens_total") - made
        good = sum(r["pass"] for r in res)
        s = {"round": rnd["name"], "arm": arm["name"], "args": arm["args"], "lanes": arm.get("lanes", 8), "serve": rnd.get("serve", []), "passed": good,
             "of": len(jobs), "wall_s": round(wall), "tokens": round(made), "tok_s": round(made / wall, 1), "fixes_per_hour": round(3600 * good / wall, 1),
             "lane_s_median": sorted(r["wall_s"] for r in res)[len(res) // 2] if res else None, "preemptions": metric("vllm:num_preemptions_total")}
        with open(f"{OUT}/{rnd['name']}/{arm['name']}.summary.json", "w") as f:
            json.dump(s, f)
        say("SUMMARY", json.dumps(s))


def main():
    os.chmod(HERE, 0o700); os.makedirs(f"{HERE}/rounds", exist_ok=True); os.makedirs(OUT, exist_ok=True)
    errs = []

    def guard(f):
        try:
            f()
        except Exception as e:
            errs.append(e); say("setup failed", f.__name__, traceback.format_exc()[-1500:])

    say(sh("nvidia-smi --query-gpu=name,memory.total --format=csv,noheader").stdout.strip())
    get_vllm()          # installs uv, which the tasks need too
    x = threading.Thread(target=guard, args=(get_tasks,)); x.start(); guard(lambda: serve([])); x.join()
    for i in range(64):
        sh(f"useradd -M u{i}", check=False)
    sh(f"chmod 700 {W}")
    if errs:
        sys.exit(1)
    done, last = set(), time.time()
    while time.time() - last < IDLE_S and not os.path.exists(f"{HERE}/rounds/STOP"):
        new = sorted(set(glob.glob(f"{HERE}/rounds/*.json")) - done)
        if not new:
            time.sleep(3); continue
        done.add(new[0])
        try:
            time.sleep(1)       # an upload may still be writing
            run_round(json.load(open(new[0])))
        except Exception:
            say("round failed", new[0], traceback.format_exc()[-2500:])
        last = time.time()
    say("done"); os.killpg(SERVER["proc"].pid, 15)


if __name__ == "__main__":
    main()
