"""The half of the grader that runs inside the jail.

usage: python3 -I inner.py spec.json   (prints {test_id: result} on stdout)
"""
import json
import os
import re
import resource
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

STAGE = Path.cwd()
TIMEOUT = 10
FMT = {"%e": r"[\\/]", "%s": r"[^\r\n]+", "%S": r"[^\r\n]*", "%a": r".+", "%A": r".*",
       "%w": r"\s*", "%i": r"[+-]?\d+", "%d": r"\d+", "%x": r"[0-9a-fA-F]+",
       "%f": r"[+-]?\.?\d+\.?\d*(?:[Ee][+-]?\d+)?", "%c": r".", "%0": r"\x00"}


def sections(text):
    out, cur = {}, None
    for line in text.splitlines(keepends=True):
        m = re.match(r"^--([A-Z_]+)--\s*$", line)
        if m:
            cur = m.group(1)
            out[cur] = ""
        elif cur:
            out[cur] += line
    return out


def expectf_regex(exp):
    """Translate run-tests.php's EXPECTF placeholders into a regex."""
    out = ""
    for part in re.split(r"(%r.*?%r)", exp, flags=re.S):
        if part.startswith("%r") and part.endswith("%r") and len(part) >= 4:
            out += "(?:" + part[2:-2] + ")"
            continue
        for tok in re.split(r"(%[esSaAwidxfc0])", part):
            out += FMT[tok] if tok in FMT else re.escape(tok)
    return out


def norm(text):
    return text.replace("\r\n", "\n").strip()


def matches(stdout, sec):
    if "EXPECT" in sec:
        return norm(stdout) == norm(sec["EXPECT"])
    try:
        return re.fullmatch(expectf_regex(norm(sec["EXPECTF"])), norm(stdout), re.S) is not None
    except re.error:
        return False


def first_difference(stdout, sec):
    """'want <line> | got <line>' for the first line that differs."""
    fmt = "EXPECT" not in sec
    want = norm(sec.get("EXPECTF" if fmt else "EXPECT", "")).split("\n")
    got = norm(stdout).split("\n")
    for i in range(max(len(want), len(got))):
        w = want[i] if i < len(want) else None
        g = got[i] if i < len(got) else None
        same = w == g
        if not same and fmt and w is not None and g is not None:
            try:
                same = re.fullmatch(expectf_regex(w), g) is not None
            except re.error:
                same = False
        if not same:
            w = "<end>" if w is None else w[:60]
            g = "<end>" if g is None else g[:60]
            return f"want {w} | got {g}"
    return "differs in a multi-line placeholder"


def limits():
    resource.setrlimit(resource.RLIMIT_CPU, (TIMEOUT, TIMEOUT + 1))
    resource.setrlimit(resource.RLIMIT_FSIZE, (4 << 20, 4 << 20))
    resource.setrlimit(resource.RLIMIT_AS, (4 << 30, 4 << 30))


def run_one(item):
    n, test, show = item
    path = Path(test["path"])
    sec = sections(path.read_bytes().decode(errors="surrogateescape"))  # keep a lone CR
    work = STAGE / f"w{n}"
    work.mkdir()
    # files the test includes or reads sit beside it
    for other in path.parent.iterdir():
        if other.suffix not in (".phpt", ".php") and other.parent != STAGE:
            try:
                (work / other.name).symlink_to(other)
            except OSError:
                pass
    script = work / (path.stem + ".php")
    script.write_text(sec.get("FILE", ""), errors="surrogateescape")
    out, err = work / ".out", work / ".err"
    status, rc = None, 0
    with out.open("wb") as fo, err.open("wb") as fe:
        try:
            rc = subprocess.run([str(STAGE / "phpcob"), str(script)], cwd=work, stdout=fo, stderr=fe,
                                stdin=subprocess.DEVNULL, timeout=TIMEOUT, preexec_fn=limits,
                                env={"PATH": "", "COB_LIBRARY_PATH": ""}).returncode
        except subprocess.TimeoutExpired:
            status = "TIMEOUT"
    stdout = out.read_bytes()[:200_000].decode(errors="surrogateescape")
    stderr = err.read_bytes()[:20_000].decode(errors="replace")
    res = {"status": "PASS", "stage": "", "reason": ""}
    if status is None and matches(stdout, sec):
        pass
    else:
        unsupported = re.search(r"^UNSUPPORTED: (.*)$", stderr, re.M)
        libcob = re.search(r"libcob: (.*)$", stderr, re.M)
        if unsupported:
            what = re.sub(r" at line \d+", "", unsupported.group(1))
            res = {"status": "FAIL", "stage": "unsupported", "reason": what[:200]}
        elif status == "TIMEOUT" or rc in (-9, -24):
            res = {"status": "TIMEOUT", "stage": "run", "reason": "timeout"}
        elif libcob or rc not in (0, 255):
            why = libcob.group(1) if libcob else f"exit status {rc}"
            res = {"status": "CRASH", "stage": "run", "reason": why[:200]}
        else:
            res = {"status": "FAIL", "stage": "output", "reason": first_difference(stdout, sec)}
    res["reason"] = res["reason"].encode(errors="replace").decode()
    if show:
        clean = lambda s: s.encode(errors="replace").decode()
        res.update(source=clean(sec.get("FILE", "")), actual=clean(stdout), stderr=stderr,
                   expected=clean(sec.get("EXPECT") or sec.get("EXPECTF", "")))
    return test["id"], res


def main():
    spec = json.loads(Path(sys.argv[1]).read_text())
    items = [(n, t, spec["show"]) for n, t in enumerate(spec["tests"])]
    with ThreadPoolExecutor(max(1, spec["jobs"])) as ex:
        print(json.dumps(dict(ex.map(run_one, items))))


if __name__ == "__main__":
    main()
