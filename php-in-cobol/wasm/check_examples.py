#!/usr/bin/env python3
"""Check that the page's example scripts print what PHP 8.3 prints.

usage: check_examples.py <examples.js> <wasm dir>   (needs node and php)
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    examples_js, wasm = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    dump = f"import({json.dumps(str(examples_js))}).then(m => console.log(JSON.stringify(m.EXAMPLES)))"
    examples = json.loads(subprocess.run(["node", "-e", dump], capture_output=True, text=True, check=True).stdout)
    bad = 0
    for ex in examples:
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "main.php"
            f.write_text(ex["code"])
            php = subprocess.run(["php", "-d", "display_errors=1", "-d", "error_reporting=E_ALL", str(f)],
                                 capture_output=True, timeout=60)
            ours = subprocess.run(["node", str(HERE / "run_wasm.js"), str(wasm), str(f)],
                                  capture_output=True, timeout=60)
        want = php.stdout.replace(str(f).encode(), b"/main.php")
        same = want == ours.stdout
        print(f"{'ok ' if same else 'BAD'} {ex['id']} ({len(ours.stdout)} bytes)")
        if not same:
            bad += 1
            w, g = want.decode(errors="replace").split("\n"), ours.stdout.decode(errors="replace").split("\n")
            for i in range(max(len(w), len(g))):
                a, b = (w[i] if i < len(w) else "<end>"), (g[i] if i < len(g) else "<end>")
                if a != b:
                    print(f"    line {i + 1}: php {a!r}\n           ours {b!r}")
                    break
            print("    stderr:", ours.stderr.decode(errors="replace")[:300])
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
