"""Kaggle T4 x2: how should Cascade-3 be driven as a coding agent? Same model, same tasks, NVIDIA's harness
(mini-swe-agent 2.1.0's benchmark prompts, one bash tool), three ways of handling its thinking."""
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


# ---------------------------------------------------------------- the model, prompted token by token
API = "http://127.0.0.1:8080"


def post(path, body, timeout=7200):
    q = urllib.request.Request(API + path, json.dumps(body).encode(), {"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(q, timeout=timeout))


def tok(s):
    return post("/tokenize", {"content": s, "add_special": False, "parse_special": True})["tokens"]


class Chat:
    """Appends to one token list, so every turn is an exact extension of the last (a Mamba state cannot rewind)."""

    def __init__(self, first_prompt, slot, arm):
        self.t = tok(first_prompt); self.slot = slot; self.arm = arm; self.turns = []

    def gen(self, think, n):
        head = "<|im_start|>assistant\n<think>" + ("" if think else "</think>")
        r = post("/completion", {"prompt": self.t + tok(head), "n_predict": n, "temperature": 1.0, "top_p": 0.95, "top_k": 0,
                                 "min_p": 0, "cache_prompt": True, "id_slot": self.slot, "return_tokens": True,
                                 "stop": ["</tool_response>"]})
        return head, r["content"], r["tokens"], r["timings"], r.get("stop_type")

    def turn(self):
        a = self.arm; t = time.time()
        head, text, toks, tm, stop = self.gen(a["think"], a["cap"])
        spent = len(toks); redo = False
        if a["think"] and a.get("redo") and "</think>" not in text:
            redo = True  # still thinking at the cap: drop it and answer this turn without thinking
            if a.get("nudge"):
                self.user(CFG["nudge"])
            head, text, toks, tm, stop = self.gen(False, 16384); spent += len(toks)
        think, _, body = text.partition("</think>") if head.endswith("<think>") else ("", "", text)
        if toks and toks[-1] in (2, 11):
            toks = toks[:-1]
        self.t += tok(head) + toks + tok("<|im_end|>\n")
        self.turns.append({"tokens": spent, "think_chars": len(think), "body_chars": len(body), "redo": redo, "stop": stop,
                           "s": round(time.time() - t, 1), "prompt": len(self.t), "tps": round(tm.get("predicted_per_second", 0), 1),
                           "prefill_s": round(tm.get("prompt_ms", 0) / 1000, 1), "think": think[-3000:], "body": body[:3000]})
        return body

    def tools(self, outs):
        self.t += tok("<|im_start|>tool\n" + "".join(f"<tool_response>\n{o}\n</tool_response>\n" for o in outs) + "<|im_end|>\n")

    def user(self, s):
        self.t += tok(f"<|im_start|>user\n{s}<|im_end|>\n")


def calls(body):
    out = []
    for name, args in re.findall(r"<function=([^>\n]+)>(.*?)(?:</function>|\Z)", body, re.S):
        m = re.search(r"<parameter=command>\n?(.*?)\n?</parameter>", args, re.S)
        out.append(m.group(1) if name.strip() == "bash" and m else None)
    return out


def run_lane(t, arm, slot, first_prompt, templates, limit_s):
    from jinja2 import Template
    rid = f"{t['id']}--{arm['name']}"; user = f"u{slot}"
    d = f"/home/{user}/{t['id']}"
    sh(f"mkdir -p /home/{user} && cp -r {W}/base/{t['id']} {d} && chown -R {user} /home/{user}")
    env = {"HOME": f"/home/{user}", "PATH": f"/opt/env/{t['id']}/bin:/usr/local/bin:/usr/bin:/bin", "PAGER": "cat", "PYTHONPATH": f"{d}/src:{d}" if t.get("python") else "",
           "PIP_PROGRESS_BAR": "off", "LANG": "C.UTF-8"}
    if arm.get("draft"):
        first_prompt = first_prompt.replace("## Command Execution Rules", CFG["draft"] + "\n\n## Command Execution Rules", 1)
        assert CFG["draft"] in first_prompt
    seen = {"tree": None}

    def feedback():
        """What lane_agent.py adds after a turn that changed files: the outcome of the acceptance test."""
        if not (arm.get("gate") and t["id"] == "monsters"):
            return ""
        git = f"git -c safe.directory='*' -C {d}"
        state = sh(f"{git} rev-parse HEAD; {git} status --porcelain -uall; {git} diff HEAD; cd {d} && git -c safe.directory='*' ls-files -o --exclude-standard | xargs -r sha1sum").stdout
        old, seen["tree"] = seen["tree"], state
        if old is None or old == state:
            return ""
        r = subprocess.run(["/usr/sbin/runuser", "-u", user, "--", "bash", "-c", "node /opt/gate.mjs"], cwd=d, env=env, text=True, errors="replace",
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=300)
        say(rid, "GATE", r.returncode, r.stdout[-150:].replace("\n", " | "))
        if r.returncode == 0:
            return "\n<acceptance_check>\nPASSED. If every part of the task is done, submit now.\n</acceptance_check>"
        return "\n<acceptance_check>\nstill fails:\n" + "\n".join(r.stdout.strip().splitlines()[-15:])[-1500:] + "\n</acceptance_check>"
    feedback()
    chat = Chat(first_prompt.replace("/testbed", d).replace("@GATE@", "/opt/gate.mjs"), slot, arm)
    t0 = time.time(); end = None; misses = 0; steps = []
    while end is None:
        if time.time() - t0 > limit_s or len(chat.turns) >= 250 or len(chat.t) > CFG["ctx"] - 20000:
            end = "limit"; break
        body = chat.turn(); u = chat.turns[-1]; cs = calls(body)
        if not cs or None in cs:
            misses += 1
            if misses >= 6:
                end = "no tool call"
            chat.user(Template(templates["format_error_template"]).render(
                error="No tool calls found in the response. Every response MUST include at least one tool call.")); u["cmds"] = []
            say(rid, f"turn {len(chat.turns)}: {u['tokens']} tok {u['s']}s NO CALL stop={u['stop']}"); continue
        outs = []
        for c in cs:
            try:
                p = subprocess.run(["/usr/sbin/runuser", "-u", user, "--", "bash", "-c", c], cwd=d, env=env, text=True, errors="replace",
                                   stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
                o = {"output": p.stdout, "returncode": p.returncode, "exception_info": ""}
            except subprocess.TimeoutExpired as e:
                raw = e.output.decode(errors="replace") if isinstance(e.output, bytes) else (e.output or "")
                o = {"output": raw, "returncode": -1, "exception_info": "the command timed out after 120 s"}
            if o["output"].lstrip().startswith("COMPLETE_TASK_AND_SUBMIT_FINAL_OUTPUT") and o["returncode"] == 0:
                end = "submitted"
            outs.append(Template(templates["observation_template"]).render(output=o))
        u["cmds"] = [c[:1500] for c in cs]; u["outs"] = [o[-1500:] for o in outs]
        say(rid, f"turn {len(chat.turns)}: {u['tokens']} tok{' REDO' if u['redo'] else ''} {u['s']}s ctx {u['prompt']} |", " ".join(cs[0].split())[:90])
        outs[-1] += feedback()
        chat.tools(outs)
    wall = time.time() - t0
    try:
        diff = sh(f"cd {d} && git -c safe.directory='*' add -A && git -c safe.directory='*' diff --cached HEAD").stdout
        # grade a clean copy that has only the lane's change, run as root after the lane is done
        g = f"{W}/check/{rid}"; sh(f"rm -rf {g} && cp -r {W}/base/{t['id']} {g}")
        if diff.strip():
            apply(g, diff)
        ok, why = grade(t, g)
    except Exception as e:
        ok, why, diff = False, repr(e)[-1500:], locals().get("diff", "")
    res = {"id": rid, "task": t["id"], "arm": arm["name"], "pass": ok, "end": end, "wall_s": round(wall), "turns": len(chat.turns),
           "tokens": sum(x["tokens"] for x in chat.turns), "think_chars": sum(x["think_chars"] for x in chat.turns),
           "body_chars": sum(x["body_chars"] for x in chat.turns), "redos": sum(x["redo"] for x in chat.turns), "why": why[-1500:], "diff": diff[:60000], "log": chat.turns}
    json.dump(res, open(f"{OUT}/runs/{rid}.json", "w"))
    say("RESULT", rid, "PASS" if ok else "FAIL", end, f"{wall:.0f}s", res["turns"], "turns", res["tokens"], "tokens", "" if ok else why[-200:].replace("\n", " | "))


def main():
    open("/opt/gate.mjs", "w").write(CFG["gate"]); os.chmod("/opt/gate.mjs", 0o644)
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
    jobs = [(t, a) for t in CFG["tasks"] for a in CFG["arms"] if not CFG.get("only") or f"{t['id']}--{a['name']}" in CFG["only"]]
    free = list(range(n)); cv = threading.Condition(); ts = []

    def go(t, a):
        with cv:
            while not free:
                cv.wait()
            slot = free.pop(0)
        try:
            run_lane(t, a, slot, CFG["prompts"][t["id"]], CFG["templates"], CFG["limit_s"])
        except Exception:
            say("LANE FAILED", t["id"], a["name"], traceback.format_exc()[-1500:])
        with cv:
            free.append(slot); cv.notify()
    for t, a in jobs:
        x = threading.Thread(target=go, args=(t, a)); x.start(); ts.append(x); time.sleep(0.5)
    [x.join() for x in ts]
    srv.terminate(); say("done")


main()
