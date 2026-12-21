"""Pick small, self-contained Zend/tests cases that local PHP passes.

Usage: python3 select_tests.py <php-src/Zend/tests> <out_dir> [n]
Keeps a test only if it has --FILE-- and --EXPECT-- and no other sections that
change how it runs (SKIPIF, INI, ARGS, EXPECTF, ...), its FILE is short, and
`php` prints exactly its EXPECT.
"""
import re, subprocess, sys, tempfile
from pathlib import Path

ALLOWED = {"TEST", "FILE", "EXPECT", "DESCRIPTION", "CREDITS"}

def sections(text):
    out, cur = {}, None
    for line in text.splitlines(keepends=True):
        m = re.match(r"^--([A-Z_]+)--\s*$", line)
        if m:
            cur = m.group(1); out[cur] = ""
        elif cur:
            out[cur] += line
    return out

def main():
    src, dst = Path(sys.argv[1]), Path(sys.argv[2])
    n = int(sys.argv[3]) if len(sys.argv) > 3 else 20
    dst.mkdir(parents=True, exist_ok=True)
    picked = []
    for p in sorted(src.glob("*.phpt")):
        s = sections(p.read_text(errors="replace"))
        if set(s) - ALLOWED or "FILE" not in s or "EXPECT" not in s:
            continue
        code = s["FILE"]
        lines = code.strip().count("\n") + 1
        if lines > 30 or re.search(r"class |interface |trait |enum |fiber|Fiber|yield|eval|include|require|declare|namespace|static fn|=>|\$GLOBALS|goto|__", code):
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".php", delete=False) as f:
            f.write(code)
        try:
            r = subprocess.run(["php", "-n", f.name], capture_output=True, text=True, timeout=5)
        except subprocess.TimeoutExpired:
            continue
        if r.stdout.strip() != s["EXPECT"].strip():
            continue
        picked.append((lines, p.name, code, s["EXPECT"]))
    picked.sort()
    # spread across sizes so the set climbs from trivial to harder
    step = max(1, len(picked) // n)
    chosen = picked[::step][:n]
    for _, name, code, exp in chosen:
        stem = name[:-5]
        (dst / f"{stem}.php").write_text(code)
        (dst / f"{stem}.expect").write_text(exp)
    print(f"{len(picked)} eligible, wrote {len(chosen)}")
    for lines, name, *_ in chosen:
        print(lines, name)

if __name__ == "__main__":
    main()
