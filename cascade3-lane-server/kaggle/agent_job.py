"""Kaggle T4 x2: lane_agent.py itself, old and new, against Cascade-3 on bug reports graded by hidden tests."""
import base64, glob, json, os, re, shutil, subprocess, sys, threading, time, traceback, urllib.request

CFG = json.loads(base64.b64decode("__CFG__"))
OUT, W = "/kaggle/working", "/tmp/w"
os.makedirs(W, exist_ok=True); os.makedirs(f"{OUT}/runs", exist_ok=True)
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


# ---------------------------------------------------------------- setup, three jobs side by side
def get_server():
    prev = glob.glob("/kaggle/input/**/llama-server", recursive=True)
    if prev:
        shutil.copy(prev[0], f"{W}/llama-server"); os.chmod(f"{W}/llama-server", 0o755)
        say("llama-server: reused"); return
    sh(f"curl -sfL -o {W}/mm https://github.com/mamba-org/micromamba-releases/releases/latest/download/micromamba-linux-64 && chmod +x {W}/mm")
    sh(f"CONDA_OVERRIDE_CUDA=12.9 {W}/mm create -y -q -r {W}/mmroot -p {W}/lc -c conda-forge 'llama.cpp=13209=cuda129*'")
    open(f"{W}/llama-server", "w").write(f'#!/bin/bash\nexec {W}/lc/bin/llama-server "$@"\n'); os.chmod(f"{W}/llama-server", 0o755)
    say("llama-server: installed", sh(f"{W}/llama-server --list-devices", check=False).stdout[-600:])


def get_model():
    url = "https://huggingface.co/Jpluethe/Nemotron-Labs-Cascade-3-30B-A3B-GGUF/resolve/main/cascade-3-Q4_0-experts-Q8_0.gguf"
    sh(f"cd {W} && (command -v aria2c >/dev/null || (apt-get update -qq && apt-get install -y -qq aria2) >/dev/null 2>&1); "
       f"aria2c -q -x 12 -s 12 -o model.gguf '{url}' || curl -sfL -o model.gguf '{url}'")
    say("model:", os.path.getsize(f"{W}/model.gguf"), "bytes")


def get_tasks():
    sh("curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR=/usr/local/bin sh")
    sh("curl -sfL https://nodejs.org/dist/v22.12.0/node-v22.12.0-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1")
    os.environ["UV_PYTHON_INSTALL_DIR"] = "/opt/uvpy"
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


# ---------------------------------------------------------------- lanes
API = "http://127.0.0.1:8080"
PORT = 0


def post(path, body, timeout=7200):
    q = urllib.request.Request(API + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(q, timeout=timeout))


def tok(s):
    return post("/tokenize", {"content": s, "add_special": False, "parse_special": True})["tokens"]


def run_lane(t, arm, slot, rep):
    rid = f"{t['id']}--{arm['name']}" + (f"-{rep}" if rep else ""); user = f"u{slot}"
    d = f"/home/{user}/{t['id']}"
    sh(f"rm -rf {d}; mkdir -p /home/{user} && cp -r {W}/base/{t['id']} {d} && chown -R {user} /home/{user}")
    env = {"HOME": f"/home/{user}", "PATH": f"/opt/env/{t['id']}/bin:/usr/local/bin:/usr/bin:/bin", "LANG": "C.UTF-8", "PYTHONPATH": f"{d}/src:{d}",
           "PIP_PROGRESS_BAR": "off", "LANE_AGENT_URL": f"http://127.0.0.1:{PORT}/{slot}/{rid}", "LANE_AGENT_CONTEXT": str(CFG["ctx"])}
    task = CFG["reports"][t["id"]]
    cmd = ["/usr/sbin/runuser", "-u", user, "--", f"/opt/env/{t['id']}/bin/python", f"/opt/agents/{arm['agent']}/lane_agent.py",
           *arm["args"], *(["--task", task] if arm.get("task") else []), CFG["prompts"][arm["agent"]].replace("@TASK@", task)]
    t0 = time.time()
    p = subprocess.Popen(cmd, cwd=d, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors="replace", start_new_session=True)
    try:
        out, err = p.communicate(timeout=CFG["limit_s"]); end = "ended"
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, 9); out, err = p.communicate(); end = "limit"
    wall = time.time() - t0
    open(f"{OUT}/runs/{rid}.jsonl", "w").write(out)
    ev = [json.loads(x) for x in out.splitlines() if x.startswith("{") and x.endswith("}")]
    said = [e["message"] for e in ev if e["type"] == "message_end"]
    turns = [m for m in said if m.get("usage")]
    diff = ""
    try:
        diff = sh(f"cd {d} && git -c safe.directory='*' add -A && git -c safe.directory='*' diff --cached HEAD").stdout
        g = f"{W}/check/{rid}"; sh(f"rm -rf {g} && cp -r {W}/base/{t['id']} {g}")
        if diff.strip():
            apply(g, diff)
        ok, why = grade(t, g)
    except Exception as e:
        ok, why = False, repr(e)[-1500:]
    res = {"id": rid, "task": t["id"], "arm": arm["name"], "rep": rep, "pass": ok, "end": end, "wall_s": round(wall), "turns": len(turns),
           "tokens": sum(m["usage"]["output"] for m in turns), "read": sum(m["usage"]["input"] + m["usage"]["cacheRead"] for m in turns),
           "think_chars": sum(len(c["thinking"]) for m in turns for c in m["content"] if c["type"] == "thinking"),
           "tool_errors": sum(bool(e.get("isError")) for e in ev), "why": why[-1500:], "diff": diff[:60000], "stderr": err[-800:],
           "final": said[-1]["content"][-1].get("text", "")[-400:] if said else ""}
    json.dump(res, open(f"{OUT}/runs/{rid}.json", "w"))
    say("RESULT", rid, "PASS" if ok else "FAIL", end, f"{wall:.0f}s", res["turns"], "turns", res["tokens"], "tokens",
        "" if ok else why[-200:].replace("\n", " | "), err[-200:])


def main():
    global PORT
    for a, files in CFG["agents"].items():
        os.makedirs(f"/opt/agents/{a}")
        for f, text in files.items():
            open(f"/opt/agents/{a}/{f}", "w").write(text)
    sh("chmod -R a+rX /opt/agents")
    errs = []

    def guard(f):
        try:
            f()
        except Exception:
            errs.append(f.__name__); say("SETUP FAILED", f.__name__, traceback.format_exc()[-2500:])
    ths = [threading.Thread(target=guard, args=(f,)) for f in (get_server, get_model, get_tasks)]
    [x.start() for x in ths]; [x.join() for x in ths]
    if errs:
        sys.exit(1)
    n = CFG["parallel"]
    for i in range(n):
        sh(f"id u{i} >/dev/null 2>&1 || useradd --create-home u{i}"); sh(f"chmod 700 /home/u{i}")
    log = open(f"{OUT}/server.log", "w")
    srv = subprocess.Popen([f"{W}/llama-server", "-m", f"{W}/model.gguf", "-ngl", "99", "--parallel", str(n), "-c", str(n * CFG["ctx"]),
                            "--port", "8080", "--host", "127.0.0.1", "-fa", "on", "-b", "2048", "-ub", "1024", "--no-webui"], stdout=log, stderr=subprocess.STDOUT)
    for _ in range(300):
        try:
            if json.load(urllib.request.urlopen(API + "/health", timeout=5)).get("status") == "ok":
                break
        except Exception:
            pass
        if srv.poll() is not None:
            say("SERVER DIED", open(f"{OUT}/server.log").read()[-3000:]); sys.exit(1)
        time.sleep(2)
    say("server up;", sh("nvidia-smi --query-gpu=memory.used,memory.total --format=csv,noheader").stdout.replace("\n", " ; "))
    r = post("/completion", {"prompt": tok("def fib(n):"), "n_predict": 128}); say("solo speed", r["timings"]["predicted_per_second"])
    space = {}
    exec(compile(CFG["shim"], "shim.py", "exec"), space)
    srv2 = space["make"](API, CFG["template"], CFG["think_end"], say); PORT = srv2.server_port
    threading.Thread(target=srv2.serve_forever, daemon=True).start()
    jobs = [(t, a, r) for a in CFG["arms"] for r in range(a.get("reps", 1)) for t in CFG["tasks"] if t["id"].startswith(a.get("only", ""))]
    free = list(range(n)); cv = threading.Condition(); ts = []

    def go(t, a, rep, slot):
        try:
            run_lane(t, a, slot, rep)
        except Exception:
            say("LANE FAILED", t["id"], a["name"], traceback.format_exc()[-1500:])
        with cv:
            free.append(slot); cv.notify()
    for t, a, rep in jobs:      # in order, so an arm is complete before the next one takes the slots
        with cv:
            while not free:
                cv.wait()
            slot = free.pop(0)
        if time.time() - T0 > CFG["stop_starting_s"]:
            say("no time left for", t["id"], a["name"]); break
        x = threading.Thread(target=go, args=(t, a, rep, slot)); x.start(); ts.append(x)
    [x.join() for x in ts]
    srv.terminate(); say("done")


main()
