#!/usr/bin/env python3
"""Grade the native and wasm builds on the same tests and list where they differ.

usage: parity.py --interp DIR --wasm DIR [--suite a,b] [--jobs N] [--json OUT]

The interpreter's own tests/run.py stages and jails every run; for the wasm pass
its build step is replaced by one that stages the wasm module and a shim.
"""
import argparse
import fnmatch
import json
import shutil
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent

SHIM = """#!/bin/sh
exec /opt/node22/bin/node --disable-wasm-trap-handler "${0%/*}/run_wasm.js" "${0%/*}" "$1"
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--interp", required=True)
    ap.add_argument("--wasm", required=True)
    ap.add_argument("--suite", default="")
    ap.add_argument("--filter", action="append", default=[])
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--json")
    a = ap.parse_args()
    sys.path.insert(0, str(Path(a.interp).resolve() / "tests"))
    import run

    suites = [s for s in a.suite.split(",") if s] or run.suites_present()
    tests = run.list_tests(suites)
    if a.filter:
        tests = [t for t in tests if any(fnmatch.fnmatchcase(t["id"], g) for g in a.filter)]
    native = run.run_jailed([dict(t) for t in tests], a.jobs, False)

    wasm_dir = Path(a.wasm).resolve()

    def stage_wasm(out):
        for name in ("phpcob.js", "phpcob.wasm", "phprun.js"):
            shutil.copy(wasm_dir / name, out.parent / name)
        shutil.copy(HERE / "run_wasm.js", out.parent / "run_wasm.js")
        out.write_text(SHIM)
        out.chmod(0o755)
        return None

    run.build = stage_wasm
    wasm = run.run_jailed([dict(t) for t in tests], a.jobs, False)

    lost = [t for t in native if native[t]["status"] == "PASS" and wasm[t]["status"] != "PASS"]
    gained = [t for t in native if native[t]["status"] != "PASS" and wasm[t]["status"] == "PASS"]
    for suite in suites:
        ids = [t for t in native if t.startswith(suite + "/")]
        n = sum(native[t]["status"] == "PASS" for t in ids)
        w = sum(wasm[t]["status"] == "PASS" for t in ids)
        print(f"{suite}: native {n}/{len(ids)}  wasm {w}/{len(ids)}")
    print(f"pass native only: {len(lost)}; pass wasm only: {len(gained)}")
    print("wasm failure kinds on those:", Counter(wasm[t]["reason"][:60] for t in lost).most_common(8))
    for t in lost[:25]:
        print(f"  {t}: {wasm[t]['status']} {wasm[t]['reason'][:120]}")
    if a.json:
        Path(a.json).write_text(json.dumps({"native": native, "wasm": wasm}, indent=1))


if __name__ == "__main__":
    main()
