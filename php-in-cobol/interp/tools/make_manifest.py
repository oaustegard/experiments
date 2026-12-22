"""Split the eligible tests into the workers' manifests and a held-out list.

Reads .phpt files, so run it inside jail.sh:
  python3 -I make_manifest.py <eligible.json> <php-src root>   (prints JSON)

Zend/tests is split in two: "zend" holds the tests whose code uses no classes or
generators, "oop" the rest. A fifth of each suite is held out by a hash of its id,
so the split is stable and needs no stored state.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

SUITES = {"tests/lang": "lang", "Zend/tests": "zend", "ext/standard/tests/strings": "strings",
          "ext/standard/tests/array": "array", "ext/standard/tests/math": "math",
          "ext/standard/tests/general_functions": "general"}
OOP = re.compile(r"\b(class|interface|trait|enum|new|extends|implements|yield|clone|instanceof|namespace)\b|->|::")


def file_section(text):
    m = re.search(r"^--FILE--[ \t]*\r?\n(.*?)(?=^--[A-Z_]+--[ \t]*\r?$)", text, re.S | re.M)
    return m.group(1) if m else text


def main():
    eligible = json.loads(Path(sys.argv[1]).read_text())
    root = Path(sys.argv[2])
    out = {}
    for d, info in eligible["dirs"].items():
        for p in info["ok"]:
            path = root / p
            rel = p[len(d) + 1:]
            suite = SUITES[d]
            if suite == "zend" and OOP.search(file_section(path.read_text(errors="replace"))):
                suite = "oop"
            digest = hashlib.sha1(f"{suite}/{rel}".encode()).hexdigest()
            part = "heldout" if int(digest[:8], 16) % 5 == 0 else "visible"
            out.setdefault(suite, {"visible": [], "heldout": []})[part].append(rel)
    for parts in out.values():
        for names in parts.values():
            names.sort()
    print(json.dumps(out))


if __name__ == "__main__":
    main()
