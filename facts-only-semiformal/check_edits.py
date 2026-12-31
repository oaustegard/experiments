"""Verify every edit's label by running the original and the edited library over battery.py."""
import concurrent.futures, difflib, json, os, pathlib, shutil, subprocess, sys, tempfile
import packaging
from edits import E
SRC = pathlib.Path(packaging.__file__).parent
HERE = pathlib.Path(__file__).parent
def edited(key):
    f, old, new, *_ = E[key]
    t = (SRC / f).read_text()
    assert t.count(old) == 1, f"{key}: {t.count(old)} matches"
    return f, t, t.replace(old, new)
def diff(key):
    f, a, b = edited(key)
    return "".join(difflib.unified_diff(a.splitlines(True), b.splitlines(True), f"a/packaging/{f}", f"b/packaging/{f}"))
def run(key, script="battery.py"):
    with tempfile.TemporaryDirectory() as t:
        d = pathlib.Path(t) / "packaging"; shutil.copytree(SRC, d, ignore=shutil.ignore_patterns("__pycache__"))
        if key:
            f, _, b = edited(key); (d / f).write_text(b)
        r = subprocess.run([sys.executable, str(HERE / script), *[e[4] for e in E.values() if e[4]]], env={**os.environ, "PYTHONPATH": t}, capture_output=True, text=True)
        assert r.returncode == 0, (key, r.stderr[-600:])
        return json.loads(r.stdout)
if __name__ == "__main__":
    bad = 0
    keys = sys.argv[1:] or list(E)  # about 12 s an edit on 4 cores
    for k in E: edited(k)
    base = run(None); print(len(base), "results in the battery")
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for k, got in zip(keys, ex.map(run, keys)):
            d = [q for q in base if base[q] != got[q]]
            w = E[k][4]; ok = (("witness " + w) in d) if E[k][3] else not d
            bad += not ok
            print("ok " if ok else "BAD", k, E[k][3], len(d), "" if ok else (d[:4], [(base[q][:150], got[q][:150]) for q in d[:1]]))
    sys.exit(bool(bad))
