"""Small past fixes in Oskar's public repos that shipped with a test: the test must fail before and pass after."""
import concurrent.futures as cf, json, os, re, shutil, subprocess, sys, tempfile
R = "/home/user/oaustegard"
TEST = re.compile(r"(^|/)(tests?/.*\.py|test_[^/]*\.py|[^/]*_test\.py)$")


def git(r, *a):
    return subprocess.run(["git", "-C", f"{R}/{r}", *a], capture_output=True, text=True, errors="replace").stdout


def cands(r):
    for line in git(r, "log", "--no-merges", "--format=%H\t%P\t%cs\t%s").splitlines():
        sha, par, day, subj = line.split("\t", 3)
        if len(par.split()) != 1:
            continue
        rows = [x.split("\t") for x in git(r, "show", "--numstat", "--format=", "--no-renames", sha).splitlines()]
        src = [x for x in rows if x[2].endswith(".py") and not TEST.search(x[2])]
        tst = [x[2] for x in rows if TEST.search(x[2])]
        n = sum(int(a) + int(b) for a, b, _ in src if a != "-")
        if tst and 1 <= len(src) <= 3 and 2 <= n <= 70 and len(rows) <= 12:
            yield {"repo": r, "sha": sha, "parent": par, "day": day, "subject": subj, "src": [x[2] for x in src], "tests": tst, "lines": n}


def names(out, word):
    return set(re.findall(rf"^{word} (\S+)", out, re.M))


def run(d, tests):
    e = {"PATH": os.environ["PATH"], "HOME": d, "LANG": "C.UTF-8"}
    try:
        return subprocess.run([sys.executable, "-m", "pytest", "-q", "-rA", "-p", "no:cacheprovider", *tests], cwd=d, env=e, capture_output=True,
                              text=True, errors="replace", timeout=60, stdin=subprocess.DEVNULL).stdout
    except subprocess.TimeoutExpired:
        return ""


def check(c):
    d = tempfile.mkdtemp(prefix="mine-")
    try:
        subprocess.run(f"git -C {R}/{c['repo']} archive {c['sha']} | tar -x -C {d}", shell=True)
        after = run(d, c["tests"])
        for f in c["src"]:
            old = subprocess.run(["git", "-C", f"{R}/{c['repo']}", "show", f"{c['parent']}:{f}"], capture_output=True)
            if old.returncode:
                return None  # a new file, not a fix
            open(f"{d}/{f}", "wb").write(old.stdout)
        before = run(d, c["tests"])
        c["f2p"] = sorted(names(after, "PASSED") & (names(before, "FAILED")))
        c["p2p"] = len(names(after, "PASSED") & names(before, "PASSED"))
        return c if c["f2p"] else None
    finally:
        shutil.rmtree(d, ignore_errors=True)


allc = [c for r in ("claude-skills", "remex", "muninn-utilities") for c in cands(r)]
print(len(allc), "candidates", flush=True)
out = []
with cf.ThreadPoolExecutor(4) as ex:
    for c in ex.map(check, allc):
        if c:
            out.append(c); print(c["repo"], c["sha"][:8], c["day"], c["lines"], "lines", len(c["f2p"]), "f2p", c["p2p"], "p2p |", c["subject"][:90], flush=True)
json.dump(out, open("/tmp/claude-0/s/027607092056/scratchpad/kag/mined.json", "w"), indent=1)
