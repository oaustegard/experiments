#!/usr/bin/env python3
"""Run one solution file against a task's visible or hidden tests; print one JSON line.

  python3 code-lanes/judge.py <task_dir> <solution_file> visible|hidden [--timeout 20]

Python tasks: the task dir holds `<set>_tests.py` with functions named test_*; each is run in a fresh
subprocess with the solution importable as `solution`. Swift tasks: `<set>_tests.swift` is compiled together
with the solution as `main.swift` + `solution.swift`; it must print `PASS <n>/<m>` as its last line.
Output: {"compiled": bool, "passed": n, "total": m, "all_pass": bool, "error": str}.
"""
import json, os, shutil, subprocess, sys, tempfile
from pathlib import Path

RUNNER = r'''
import importlib.util, json, sys, traceback
sys.path.insert(0, ".")
import solution
spec = importlib.util.spec_from_file_location("tests", sys.argv[1]); t = importlib.util.module_from_spec(spec)
t.__dict__.update({k: v for k, v in solution.__dict__.items() if not k.startswith("_")})
spec.loader.exec_module(t)
name = sys.argv[2]
try:
    getattr(t, name)(); print("OK")
except Exception:
    print("FAIL " + traceback.format_exc().splitlines()[-1][:200]); sys.exit(1)
'''


def run(cmd, cwd, timeout):
    try:
        p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout,
                           env={"PATH": os.environ.get("PATH", ""), "HOME": cwd, "TMPDIR": cwd,
                                "CLANG_MODULE_CACHE_PATH": os.path.join(cwd, "mc")})
        return p.returncode, p.stdout, p.stderr
    except subprocess.TimeoutExpired:
        return 124, "", "timeout"


def judge_python(task, solution, which, timeout):
    tests = task / f"{which}_tests.py"
    names = [l.split("(")[0][len("def test_"):] for l in tests.read_text().splitlines() if l.startswith("def test_")]
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(solution, Path(d) / "solution.py"); shutil.copy(tests, Path(d) / "tests_file.py")
        (Path(d) / "runner.py").write_text(RUNNER)
        rc, _, err = run([sys.executable, "-I", "-c", "import ast,sys; ast.parse(open('solution.py').read())"], d, timeout)
        if rc:
            return {"compiled": False, "passed": 0, "total": len(names), "all_pass": False, "error": err[-200:]}
        passed, first = 0, ""
        for n in names:
            rc, out, _ = run([sys.executable, "-c", "import sys; sys.path.insert(0,'.'); exec(open('runner.py').read())", "tests_file.py", "test_" + n], d, timeout)
            if rc == 0 and out.strip().endswith("OK"):
                passed += 1
            elif not first:
                first = f"test_{n}: " + (out.strip().splitlines() or ["no output"])[-1]
        return {"compiled": True, "passed": passed, "total": len(names), "all_pass": passed == len(names), "error": first}


def judge_swift(task, solution, which, timeout):
    tests = task / f"{which}_tests.swift"
    with tempfile.TemporaryDirectory() as d:
        shutil.copy(solution, Path(d) / "solution.swift"); shutil.copy(tests, Path(d) / "main.swift")
        rc, _, err = run(["swiftc", "-module-cache-path", str(Path(d) / "mc"), "-o", "t", "main.swift", "solution.swift"], d, 180)
        if rc:
            return {"compiled": False, "passed": 0, "total": 0, "all_pass": False, "error": err[-300:]}
        rc, out, _ = run(["./t"], d, timeout)
        last = (out.strip().splitlines() or [""])[-1]
        if last.startswith("PASS "):
            n, m = last[5:].split("/")
            return {"compiled": True, "passed": int(n), "total": int(m), "all_pass": n == m, "error": ""}
        return {"compiled": True, "passed": 0, "total": 0, "all_pass": False, "error": f"rc={rc} " + out[-200:]}


def main():
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    timeout = 20
    if "--timeout" in sys.argv:
        timeout = int(sys.argv[sys.argv.index("--timeout") + 1]); a = [x for x in a if x != str(timeout)]
    task, solution, which = Path(a[0]), Path(a[1]).resolve(), a[2]
    meta = json.loads((task / "meta.json").read_text())
    res = (judge_swift if meta["language"] == "swift" else judge_python)(task.resolve(), solution, which, timeout)
    print(json.dumps(res))


if __name__ == "__main__":
    main()
