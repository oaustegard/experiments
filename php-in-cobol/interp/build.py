#!/usr/bin/env python3
"""Build the interpreter: one object per source file, cached by content hash.

usage: build.py [--out PATH] [--quiet]
The cache directory is $PHPCOB_CACHE (default: .cache beside this file).
"""
import argparse
import concurrent.futures
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
# -fec: stop with a message instead of corrupting memory on a bad subscript
FLAGS = ["-free", "-O2", "-fnotrunc", "-fec=EC-BOUND-SUBSCRIPT"]


def cc_env():
    env = dict(os.environ)
    cflags = subprocess.run(["cob-config", "--cflags"], capture_output=True, text=True).stdout.strip()
    env["COB_CFLAGS"] = cflags + " -w"
    return env


def digest(parts):
    h = hashlib.sha256()
    for p in parts:
        h.update(p)
        h.update(b"\0")
    return h.hexdigest()[:24]


def build(out, quiet=False):
    cache = Path(os.environ.get("PHPCOB_CACHE") or ROOT / ".cache")
    cache.mkdir(parents=True, exist_ok=True)
    env = cc_env()
    copy_blob = b"".join(p.name.encode() + p.read_bytes() for p in sorted((ROOT / "copy").glob("*.cpy")))
    sources = sorted((ROOT / "src").glob("*.cob")) + sorted((ROOT / "src" / "builtins").glob("*.cob"))
    main = ROOT / "src" / "main.cob"
    units = [s for s in sources if s != main]
    errors = []

    def compile_one(src, is_main=False, objs=()):
        key = digest([" ".join(FLAGS).encode(), copy_blob, src.read_bytes()]
                     + ([o.name.encode() for o in objs] if is_main else []))
        target = cache / (f"main-{key}" if is_main else f"{src.stem}-{key}.o")
        if target.exists():
            return target
        fd, tmp = tempfile.mkstemp(dir=cache, suffix="" if is_main else ".o")
        os.close(fd)
        cmd = ["cobc"] + (["-x"] if is_main else ["-c"]) + FLAGS + ["-I", str(ROOT / "copy"), "-o", tmp, str(src)]
        cmd += [str(o) for o in objs]
        r = subprocess.run(cmd, capture_output=True, text=True, env=env, cwd=cache)
        if r.returncode != 0:
            Path(tmp).unlink(missing_ok=True)
            lines = [ln for ln in (r.stdout + r.stderr).splitlines() if "error" in ln or "undefined" in ln]
            errors.append("\n".join(lines[:30]) or (r.stdout + r.stderr)[-3000:])
            return None
        os.replace(tmp, target)
        return target

    with concurrent.futures.ThreadPoolExecutor(max_workers=os.cpu_count() or 2) as ex:
        objs = list(ex.map(compile_one, units))
    if not errors:
        exe = compile_one(main, is_main=True, objs=objs)
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_name(out.name + f".{os.getpid()}")
    shutil.copy2(exe, tmp)
    os.chmod(tmp, 0o755)
    os.replace(tmp, out)
    if not quiet:
        print(f"built {out} from {len(sources)} sources")
    return 0


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "bin" / "phpcob"))
    ap.add_argument("--quiet", action="store_true")
    a = ap.parse_args()
    sys.exit(build(a.out, a.quiet))
