"""Count the phpt tests a COBOL PHP can be graded on.

A test is usable if it has only FILE plus EXPECT or EXPECTF (and harmless
sections), and local PHP 8.3 (`php -n`) reproduces its expected output.
This RUNS php-src test files, so run it only inside scripts/jail.sh (see
PLAN.md, task 1). Writes eligible.json beside the --out path.

Usage: python3 eligible.py <php-src root> --out <eligible.json> <dir> [<dir> ...]
"""
import json, os, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

OK = {"TEST", "FILE", "EXPECT", "EXPECTF", "DESCRIPTION", "CREDITS", "CLEAN", "XFAIL", "CONFLICTS"}
FMT = {"%e": r"[\\/]", "%s": r"[^\r\n]+", "%S": r"[^\r\n]*", "%a": r".+", "%A": r".*",
       "%w": r"\s*", "%i": r"[+-]?\d+", "%d": r"\d+", "%x": r"[0-9a-fA-F]+",
       "%f": r"[+-]?\.?\d+\.?\d*(?:[Ee][+-]?\d+)?", "%c": r".", "%0": r"\x00"}


def sections(text):
    out, cur = {}, None
    for line in text.splitlines(keepends=True):
        m = re.match(r"^--([A-Z_]+)--\s*$", line)
        if m:
            cur = m.group(1); out[cur] = ""
        elif cur:
            out[cur] += line
    return out


def expectf_regex(exp):
    """Translate run-tests.php's EXPECTF placeholders into a regex."""
    out = ""
    for part in re.split(r"(%r.*?%r)", exp, flags=re.S):
        if part.startswith("%r") and part.endswith("%r") and len(part) >= 4:
            out += part[2:-2]; continue
        q = re.escape(part)
        for k, v in FMT.items():
            q = q.replace(re.escape(k), v)
        out += q
    return out


def matches(stdout, s):
    if "EXPECT" in s:
        return stdout.strip() == s["EXPECT"].strip()
    try:
        return re.fullmatch(expectf_regex(s["EXPECTF"].strip()), stdout.strip(), re.S) is not None
    except re.error:
        return False


def check(p):
    s = sections(p.read_text(errors="replace"))
    if set(s) - OK or "FILE" not in s or not ({"EXPECT", "EXPECTF"} & set(s)):
        return str(p), "sections"
    d = tempfile.mkdtemp(); f = os.path.join(d, "t.php")
    Path(f).write_text(s["FILE"])
    try:
        r = subprocess.run(["php", "-n", f], capture_output=True, text=True, timeout=10, cwd=d, errors="replace")
    except subprocess.TimeoutExpired:
        return str(p), "timeout"
    return str(p), ("ok" if matches(r.stdout, s) else "php83-fails")


def main():
    root = Path(sys.argv[1]); out = Path(sys.argv[sys.argv.index("--out") + 1])
    dirs = [a for a in sys.argv[2:] if a not in ("--out", str(out))]
    res = {}
    for d in dirs:
        files = sorted((root / d).rglob("*.phpt"))
        with ThreadPoolExecutor(4) as ex:
            rows = list(ex.map(check, files))
        counts = {}
        for _, st in rows:
            counts[st] = counts.get(st, 0) + 1
        res[d] = {"files": len(files), **counts, "ok": [p for p, st in rows if st == "ok"]}
        print(d, {k: v for k, v in res[d].items() if k != "ok"}, flush=True)
    out.write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
