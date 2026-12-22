# ---------------------------------------------------------------- outline and fill
from concurrent.futures import ThreadPoolExecutor
O = CFG["outline"]; NAMES = list(CFG["tests"]); POOL = ThreadPoolExecutor(12)
RULE = ("\nReply with one ```js code block that holds only the complete function, starting with `export function {n}(`. "
        "The other functions exist and work: call them, do not write them.")


def ask(user, think):
    head = "<think>" if think else "<think></think>"
    p = f"<|im_start|>system\nYou are an expert JavaScript programmer.<|im_end|>\n<|im_start|>user\n{user}<|im_end|>\n<|im_start|>assistant\n{head}"
    spent = 0
    r = post("/completion", {"prompt": tok(p), "n_predict": 9000 if think else 2500, "temperature": 1.0, "top_p": 0.95, "top_k": 0, "min_p": 0, "cache_prompt": False})
    spent = r["tokens_predicted"]; text = r["content"]
    if think and "</think>" not in text:
        return None, spent
    b = re.findall(r"```(?:js|javascript)?\n(.*?)```", text.split("</think>")[-1], re.S)
    return (b[-1].strip() if b else None), spent


def node(code, d):
    f = f"{d}/t{threading.get_ident()}.mjs"; open(f, "w").write(code)
    try:
        r = subprocess.run(["node", f], cwd=d, capture_output=True, text=True, timeout=20)
        return r.stdout.strip(), (r.stderr.strip() or r.stdout.strip())[:600]
    except subprocess.TimeoutExpired:
        return "", "timed out after 20 s"


def unit(n, have, d):
    mod = "\n".join(wrap(k, v) for k, v in have.items())
    out, err = node(mod + "\n" + CFG["setup"] + "\nconst M={" + ",".join(have) + "};\nconsole.log((" + CFG["tests"][n] + ")?'PASS':'the test expression is false');", d)
    return out.endswith("PASS"), err


def gate(have, d):
    open(f"{d}/lantern-maze/web/monsters.js", "w").write("\n".join(wrap(k, v) for k, v in have.items()) + "\n")
    try:
        r = subprocess.run(["node", "/opt/gate.mjs"], cwd=d, capture_output=True, text=True, timeout=200)
        return r.returncode == 0, (r.stdout + r.stderr).strip()[-2500:]
    except subprocess.TimeoutExpired:
        return False, "timed out"


def right_shape(n, c):
    return bool(c) and re.search(r"^(?:export\s+)?(?:async\s+)?(?:function|const|let)\s+" + n + r"\b", c, re.M) is not None


def wrap(n, c):
    """Each reply in its own scope, so a helper it repeats or adds cannot clash with another function's."""
    c = re.sub(r"^export\s+(?:default\s+)?", "", re.sub(r"^import .*$", "", c, flags=re.M), flags=re.M)
    return f"export const {n} = (() => {{\n{c}\nreturn {n};\n}})();"


def outline_run(arm, rep, K=4):
    think = arm == "think"; rid = f"{arm}-{rep}"; t0 = time.time(); spent = 0
    d = f"{W}/o/{rid}"; sh(f"mkdir -p {W}/o && cp -r {W}/base/monsters {d}")
    q = lambda n, extra="": f"This is the outline of an ES module:\n\n```js\n{O}```\n\nWrite the function `{n}`. This test must be true, where T is a small maze and M is the module:\n{CFG['setup']}{CFG['tests'][n]}\n{extra}" + RULE.format(n=n)
    first = {n: [POOL.submit(ask, q(n), think) for _ in range(K)] for n in NAMES}
    have, stats = {}, {}
    # leaves first, as listed in the outline; centre has no test of its own
    for n in NAMES:
        got = [f.result() for f in first[n]]; spent += sum(x[1] for x in got); err = ""; ok = False; tries = 0; good = 0
        for round_ in range(3):
            for c, _ in got:
                tries += 1
                if not right_shape(n, c):
                    err = err or "the reply held no such function"; say(rid, n, "NO FUNCTION", repr((c or "")[:150])); continue
                p, e = unit(n, have | {n: c}, d)
                good += p
                if p and not ok:
                    ok = True; best = c
                elif not p:
                    err = e; say(rid, n, "FAILS", " | ".join(x.strip() for x in e.splitlines() if x.strip())[:330])
            if ok:
                break
            got = [f.result() for f in [POOL.submit(ask, q(n, f"\nAn earlier attempt failed: {err}\n"), think) for _ in range(K)]]; spent += sum(x[1] for x in got)
        stats[n] = {"ok": ok, "tries": tries, "good": good, "err": "" if ok else err}
        if not ok:
            say(rid, "STUCK", n, err[:500].replace("\n", " | ")); break
        have[n] = best
    res = {"id": rid, "units": stats, "gates": []}; ok = False
    if len(have) == len(NAMES):
        ok, out = gate(have, d); res["gates"].append(out); say(rid, f"joined after {time.time()-t0:.0f}s, {spent} tok; gate", "PASS" if ok else out[-500:].replace("\n", " | "))
        for fix in range(8):
            if ok:
                break
            rules = "\n".join(out.splitlines()[:6])
            votes = {}
            who = (f"This is the outline of an ES module:\n\n```js\n{O}```\n\nIts acceptance test prints:\n{rules}\n\nWhich one function of the outline is most likely at fault? "
                   "Answer with its name only.")
            for f in [POOL.submit(post, "/completion", {"prompt": tok(f"<|im_start|>user\n{who}<|im_end|>\n<|im_start|>assistant\n<think></think>"), "n_predict": 40, "temperature": 1.0, "top_p": 0.95}) for _ in range(7)]:
                r = f.result(); spent += r["tokens_predicted"]
                m = re.search("|".join(NAMES), r["content"]); n = m and m[0]
                votes[n] = votes.get(n, 0) + 1
            votes.pop(None, None); n = max(votes, key=votes.get) if votes else NAMES[-1]
            u = q(n, f"\nThe present version is:\n```js\n{have[n]}\n```\nWith it, the acceptance test of the whole module prints:\n{rules}\nCorrect it.\n")
            tried = []; cut = 0
            for c, k in [f.result() for f in [POOL.submit(ask, u, t) for t in ((True, True, False, False) if think else (False,) * 4)]]:
                spent += k; cut += c is None
                if not right_shape(n, c):
                    continue
                h = have | {n: c}
                if not unit(n, h, d)[0]:
                    continue
                g, o = gate(h, d); tried.append((0 if g else o.count("FAIL ") or 99, n, h, o, g))
            say(rid, f"repair {fix+1}: blamed {votes}; {len(tried)} usable of 4, {cut} without an answer; rules failing {[x[0] for x in tried]}")
            if tried:
                b = min(tried, key=lambda x: x[0])
                if b[0] <= (out.count("FAIL ") or 99):
                    have, out, ok = b[2], b[3], b[4]
                res["gates"].append(out)
    mod = "\n".join(have.values()); lean = re.sub(r"/\*.*?\*/|^\s*//[^\n]*\n", "", mod, flags=re.S | re.M)
    res |= {"pass": ok, "wall_s": round(time.time() - t0), "tokens": spent, "module": mod, "module_tokens": len(tok(mod)), "module_tokens_no_comments": len(tok(lean))}
    json.dump(res, open(f"{OUT}/runs/outline-{rid}.json", "w"))
    say("RESULT outline", rid, "PASS" if ok else "FAIL", res["wall_s"], "s", spent, "tokens; module", res["module_tokens"], "tokens,", res["module_tokens_no_comments"], "without comments; unit tries", {n: f"{s['good']}/{s['tries']}" for n, s in stats.items()})


def main():
    open("/opt/gate.mjs", "w").write(CFG["gate"])
    ths = [threading.Thread(target=f) for f in (get_server, get_model, get_tasks)]; [x.start() for x in ths]; [x.join() for x in ths]
    srv = subprocess.Popen([f"{W}/llama-server", "-m", f"{W}/model.gguf", "-ngl", "99", "--parallel", "12", "-c", str(12 * 16384), "--port", "8080", "--host", "127.0.0.1",
                            "-fa", "on", "-b", "2048", "-ub", "1024", "--no-webui"], stdout=open(f"{OUT}/server.log", "w"), stderr=subprocess.STDOUT)
    for _ in range(300):
        try:
            if json.load(urllib.request.urlopen(API + "/health", timeout=5)).get("status") == "ok":
                break
        except Exception:
            pass
        if srv.poll() is not None:
            say("SERVER DIED", open(f"{OUT}/server.log").read()[-3000:]); sys.exit(1)
        time.sleep(2)
    say("COST in this model's tokens: outline", len(tok(O)), "tests", len(tok(json.dumps(CFG["tests"]) + CFG["setup"])), "; earlier whole-module solutions", [len(tok(x)) for x in CFG["solutions"]])
    for rep in range(1, 4):
        for arm in ("think",):
            try:
                outline_run(arm, rep)
            except Exception:
                say("RUN FAILED", arm, rep, traceback.format_exc()[-1500:])
    srv.terminate(); say("done"); os._exit(0)


main()
