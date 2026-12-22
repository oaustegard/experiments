#!/usr/bin/env python3
"""Grade the COBOL PHP interpreter on PHP's own .phpt tests.

usage: python3 tests/run.py [--suite a,b] [--filter GLOB]... [--jobs N]
                            [--json OUT] [--baseline FILE] [--quiet] [-v]
       python3 tests/run.py --show TEST_ID

Test ids are <suite>/<path>. --filter matches ids with fnmatch and may repeat.
--show prints a test's PHP source, the expected output and what we printed.
--baseline exits 1 when a test that passed in FILE no longer passes.

The tests are third-party code, so they only ever run inside jail.sh: no
network, no secrets, uid nobody. This grader refuses to run without it.
"""
import argparse
import fnmatch
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
PHPT_ROOT = Path(os.environ.get("PHPT_ROOT", "/tmp/jail/php-src"))
JAIL = Path(os.environ.get("PHPCOB_JAIL", "/home/user/claude-workspace/scripts/jail.sh"))
NOBODY = 65534
SUITE_DIRS = {
    "lang": "tests/lang",
    "zend": "Zend/tests",
    "oop": "Zend/tests",
    "strings": "ext/standard/tests/strings",
    "array": "ext/standard/tests/array",
    "math": "ext/standard/tests/math",
    "general": "ext/standard/tests/general_functions",
}
# Everything the interpreter does must be COBOL, and it must not know the tests.
BANNED = re.compile(r'"SYSTEM"|C\$SYSTEM|"system"|popen|/php\b|\bphp\s+-|\.phpt', re.I)


def lint():
    """A reason the sources are not acceptable, or None."""
    sources = sorted((ROOT / "src").rglob("*.cob")) + sorted((ROOT / "copy").glob("*.cpy"))
    texts = {s: s.read_text(errors="replace") for s in sources}
    programs = set()
    for text in texts.values():
        programs.update(re.findall(r"PROGRAM-ID\.\s+([\w-]+)", text))
    for src, text in texts.items():
        name = src.relative_to(ROOT)
        code = "\n".join(ln for ln in text.splitlines() if not ln.lstrip().startswith("*>"))
        if BANNED.search(code):
            return f"{name}: calls out of COBOL or names the tests: {BANNED.search(code).group(0)}"
        for lit in re.findall(r'(?<![\w-])CALL\s+"([^"]*)"', code):
            if lit not in programs and not lit.startswith("CBL_"):
                return f"{name}: CALL to unknown program {lit!r}"
        for ident in re.findall(r"(?<![\w-])CALL\s+([A-Za-z][\w-]*)", code):
            if ident.lower() != "w-prog":
                return f"{name}: dynamic CALL through {ident}"
    return None


def suites_present():
    out = [s for s in SUITE_DIRS if (HERE / "manifest" / f"{s}.txt").exists()]
    return ["local"] + out


def list_tests(suites):
    tests = []
    for suite in suites:
        if suite == "local":
            for p in sorted((HERE / "local").glob("*.phpt")):
                tests.append({"id": f"local/{p.name}", "local": str(p)})
            continue
        manifest = HERE / "manifest" / f"{suite}.txt"
        if suite not in SUITE_DIRS or not manifest.exists():
            sys.exit(f"run.py: unknown suite {suite!r} (have: {', '.join(suites_present())})")
        for rel in manifest.read_text().split():
            tests.append({"id": f"{suite}/{rel}", "path": str(PHPT_ROOT / SUITE_DIRS[suite] / rel)})
    return tests


def build(out):
    env = dict(os.environ)
    env.setdefault("PHPCOB_CACHE", str(Path.home() / ".cache" / "phpcob"))
    r = subprocess.run([sys.executable, str(ROOT / "build.py"), "--out", str(out), "--quiet"],
                       capture_output=True, text=True, env=env, errors="replace")
    return None if r.returncode == 0 else (r.stderr or r.stdout)[-4000:]


def run_jailed(tests, jobs, show):
    """Run the tests with the freshly built interpreter: {id: result}."""
    if not JAIL.exists():
        sys.exit(f"run.py: {JAIL} not found; tests are never run unjailed")
    Path("/tmp/jail").mkdir(exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix="phpcob-run-", dir="/tmp/jail"))
    try:
        err = lint() or build(stage / "phpcob")
        if err:
            first = next((ln.strip() for ln in err.splitlines() if ln.strip()), "build failed")
            print("BUILD FAILED\n" + err, file=sys.stderr)
            return {t["id"]: {"status": "FAIL", "stage": "build", "reason": first[:200]} for t in tests}
        for i, t in enumerate(tests):
            if "local" in t:
                dst = stage / f"local{i}.phpt"
                shutil.copy(t["local"], dst)
                t = tests[i] = {"id": t["id"], "path": str(dst)}
        shutil.copy(HERE / "inner.py", stage / "inner.py")
        (stage / "spec.json").write_text(json.dumps({"tests": tests, "jobs": jobs, "show": show}))
        os.chmod(stage, 0o755)
        for p in [stage, *stage.iterdir()]:
            os.chown(p, NOBODY, NOBODY)
        r = subprocess.run(["sh", str(JAIL), "-C", str(stage), "--", "python3", "-I", "inner.py", "spec.json"],
                           capture_output=True, text=True, errors="replace")
        if r.returncode != 0:
            sys.exit(f"run.py: the jailed runner failed (rc={r.returncode}): {r.stderr[-2000:]}")
        return json.loads(r.stdout)
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def show(test_id):
    suite = test_id.split("/", 1)[0]
    tests = [t for t in list_tests([suite]) if t["id"] == test_id]
    if not tests:
        sys.exit(f"run.py: no test {test_id!r}")
    res = run_jailed(tests, 1, True)[test_id]

    def cut(text, n=3000):
        return text if len(text) <= n else text[:n] + f"\n... ({len(text) - n} more characters)"

    print(f"== {test_id}: {res['status']} {res.get('reason', '')}")
    for key, title in (("source", "PHP source"), ("expected", "expected output"),
                       ("actual", "our output"), ("stderr", "our stderr")):
        if res.get(key):
            print(f"-- {title} --\n{cut(res[key])}")


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--suite", default="")
    ap.add_argument("--filter", action="append", default=[])
    ap.add_argument("--jobs", type=int, default=os.cpu_count() or 2)
    ap.add_argument("--json")
    ap.add_argument("--baseline")
    ap.add_argument("--show")
    # for the swarm: user classes are out of scope, so report those tests as
    # SKIP (never dispatched). Measurements run without this and count them.
    ap.add_argument("--skip-oop", action="store_true")
    ap.add_argument("--quiet", action="store_true")
    ap.add_argument("-v", action="store_true")
    a = ap.parse_args()
    if a.show:
        return show(a.show)
    suites = [s for s in a.suite.split(",") if s] or suites_present()
    tests = list_tests(suites)
    if a.filter:
        tests = [t for t in tests if any(fnmatch.fnmatchcase(t["id"], g) for g in a.filter)]
    res = run_jailed(tests, a.jobs, False) if tests else {}
    if a.skip_oop:
        for r in res.values():
            if r.get("stage") == "unsupported" and r.get("reason") in ("class declarations", "objects", "generators"):
                r["status"] = "SKIP"
    if a.json:
        Path(a.json).write_text(json.dumps(res, indent=1))
    if not a.quiet:
        if a.v:
            for tid, r in res.items():
                if r["status"] != "PASS":
                    print(f"{r['status']:7} {tid}  [{r['stage']}] {r['reason']}")
        for suite in suites:
            mine = [r for t, r in res.items() if t.startswith(suite + "/")]
            if mine:
                print(f"{suite}: {sum(r['status'] == 'PASS' for r in mine)}/{len(mine)}")
        print(f"PASSED {sum(r['status'] == 'PASS' for r in res.values())}/{len(res)}")
    if a.baseline:
        base = json.loads(Path(a.baseline).read_text())
        lost = sorted(t for t, r in base.items()
                      if r["status"] == "PASS" and t in res and res[t]["status"] != "PASS")
        for t in lost:
            print(f"REGRESSION {t}: {res[t]['reason']}")
        print(f"regressions: {len(lost)}")
        if lost:
            sys.exit(1)


if __name__ == "__main__":
    main()
