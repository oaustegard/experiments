#!/usr/bin/env python3
"""Find commits of the claude-workspace repo that can serve as graded long tasks.

A commit qualifies when, run offline inside scripts/jail.sh, at least MIN_NEW tests in the test files it touches fail
on the parent's code and pass on the commit's, and it changes 40 to 600 lines outside tests/. Writes
data/longtasks.jsonl (commit, tests that must turn green, tests that must stay green). No model calls.

    python3 longtask_mine.py
"""
import json, os, re, shutil, subprocess, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

H = Path(__file__).parent
WS = Path("/home/user/claude-workspace")
JAIL = Path("/tmp/jail/longtask")
MIN_NEW = 5
git = lambda *a: subprocess.run(["git", "-C", str(WS), *a], capture_output=True, text=True, check=True).stdout


def export(rev, dest):
    """The tree of `rev` as a fresh one-commit repo: no remote, no later history."""
    dest.mkdir(parents=True)
    ar = subprocess.Popen(["git", "-C", str(WS), "archive", rev], stdout=subprocess.PIPE)
    subprocess.run(["tar", "-x", "-C", str(dest)], stdin=ar.stdout, check=True)
    assert ar.wait() == 0
    for c in (["init", "-q"], ["add", "-A"], ["-c", "user.name=x", "-c", "user.email=x@x", "-c", "commit.gpgsign=false", "commit", "-qm", "start"]):
        subprocess.run(["git", "-C", str(dest), *c], check=True, capture_output=True)
    subprocess.run(["chown", "-R", "nobody:nogroup", str(dest)], check=True)


def pytest(dest, files):
    """{test id: passed}; None when pytest gave no report (timeout, crash)."""
    try:
        r = subprocess.run(["sh", str(WS / "scripts/jail.sh"), "-C", str(dest), "-e", "HOME=/tmp", "--", "python3", "-m", "pytest", "-q", "-rA",
                            "-p", "no:cacheprovider", "--tb=no", *files], capture_output=True, text=True, timeout=90)
    except subprocess.TimeoutExpired:
        return None
    out = dict((m[1], m[0] == "PASSED") for m in re.findall(r"^(PASSED|FAILED|ERROR) (\S+)", r.stdout, re.M))
    return out or (None if "no tests ran" not in r.stdout and "error" not in r.stdout.lower() else {})


def check(sha):
    stat = [l.split("\t") for l in git("diff", "--numstat", f"{sha}^", sha).splitlines()]
    tests = [f for a, d, f in stat if re.match(r"tests/test_[^/]*\.py$", f) and a != "0"]
    src = [(int(a) + int(d), f) for a, d, f in stat if not f.startswith("tests/") and a != "-"]
    code = [f for n, f in src if f.endswith((".py", ".sh"))]
    if not tests or not code or not 40 <= sum(n for n, _ in src) <= 600:
        return None
    root = Path(tempfile.mkdtemp(prefix="m-", dir=JAIL)); os.chmod(root, 0o755)
    try:
        after, before = root / "a", root / "b"
        export(sha, after); export(f"{sha}^", before)
        for f in tests:
            (before / f).parent.mkdir(exist_ok=True); shutil.copy(after / f, before / f)
        A, B = pytest(after, tests), pytest(before, tests)
        if A is None or B is None:
            return None
        new = sorted(t for t, ok in A.items() if ok and not B.get(t))
        return dict(sha=sha, subject=git("log", "-1", "--format=%s", sha).strip(), date=git("log", "-1", "--format=%cs", sha).strip(), tests=tests,
                    src=[f for _, f in src], src_lines=sum(n for n, _ in src), must_turn_green=new,
                    must_stay_green=sorted(t for t, ok in A.items() if ok and B.get(t)), red_at_commit=sum(not ok for ok in A.values())) if len(new) >= MIN_NEW else None
    finally:
        shutil.rmtree(root)


if __name__ == "__main__":
    JAIL.mkdir(parents=True, exist_ok=True)
    shas = git("log", "--no-merges", "--format=%H", "origin/main", "--", "tests").split()
    with ThreadPoolExecutor(4) as ex:
        rows = [r for r in ex.map(check, shas) if r]
    (H / "data/longtasks.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
    print(len(shas), "commits,", len(rows), "qualify")
    for r in rows:
        print(r["sha"][:8], r["date"], "new", len(r["must_turn_green"]), "keep", len(r["must_stay_green"]), "red", r["red_at_commit"], "lines", r["src_lines"], len(r["src"]), "files", r["subject"][:80])
