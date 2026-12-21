"""Build the COBOL PHP interpreter and grade it on the tests.

Usage: python3 run.py [test_dir] [--json out.json] [-v]
Builds src/*.cob with cobc into build/phpcob (main.cob is the entry
program), runs `build/phpcob <file.php>` for every tests/*.php, and compares
stdout with the matching .expect file after trimming surrounding whitespace,
as PHP's own test runner does. The interpreter runs with an empty PATH and
must be written in COBOL: a source that names SYSTEM or a php binary fails.
"""
import json, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
BANNED = re.compile(r'"SYSTEM"|\bC\$SYSTEM\b|/php\b|\bphp\s+-', re.I)

def build():
    srcs = sorted((HERE / "src").glob("*.cob"))
    main = HERE / "src" / "main.cob"
    if main not in srcs:
        return "src/main.cob missing"
    for s in srcs:
        if BANNED.search(s.read_text(errors="replace")):
            return f"{s.name}: calls out of COBOL (SYSTEM or php), not allowed"
    (HERE / "build").mkdir(exist_ok=True)
    others = [str(s) for s in srcs if s != main]
    cmd = ["cobc", "-x", "-free", "-o", str(HERE / "build" / "phpcob"), str(main)] + others
    r = subprocess.run(cmd, capture_output=True, text=True)
    return None if r.returncode == 0 else (r.stderr or r.stdout)[-3000:]

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    verbose = "-v" in sys.argv
    out = None
    if "--json" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--json") + 1])
        args = [a for a in args if a != str(out)]
    tdir = Path(args[0]) if args else HERE / "tests"
    err = build()
    tests = sorted(tdir.glob("*.php"))
    res = {}
    if err:
        print("BUILD FAILED\n" + err)
        res = {t.stem: "build" for t in tests}
    else:
        for t in tests:
            exp = t.with_suffix(".expect").read_text()
            try:
                r = subprocess.run([str(HERE / "build" / "phpcob"), str(t)], capture_output=True,
                                   text=True, timeout=10, env={"PATH": "", "COB_LIBRARY_PATH": ""},
                                   errors="replace")
                got, status = r.stdout, ("pass" if r.stdout.strip() == exp.strip() else "fail")
            except subprocess.TimeoutExpired:
                got, status = "", "timeout"
            res[t.stem] = status
            if verbose and status != "pass":
                print(f"--- {t.stem}: {status}\n expected: {exp.strip()[:300]!r}\n got:      {got.strip()[:300]!r}")
    n = sum(v == "pass" for v in res.values())
    for k, v in res.items():
        print(f"{v:8} {k}")
    print(f"PASSED {n}/{len(res)}")
    if out:
        out.write_text(json.dumps({"passed": n, "total": len(res), "results": res}, indent=1))

if __name__ == "__main__":
    main()
