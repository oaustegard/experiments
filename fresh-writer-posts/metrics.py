#!/usr/bin/env python3
"""Surface measures of each version of each test post: length, numbers, headers, history tells, lint hits.

    metrics.py            prints a Markdown table and writes results/metrics.json

Versions per case: `original` (the post as first published, converted to Markdown), `oskar-directed-rewrite`
(opus-fable only: the rewrite after Oskar's 2026-12-07 correction) and `fresh-writer` (post-draft/draft.md).
History tells use the same pattern as claude-workspace scripts/post_brief.py; lint is declauding's
declaude_lint.py with --statement-headers when it is installed.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, "/home/user/claude-workspace/scripts")
from post_brief import HISTORY_TELLS

LINT = Path("/mnt/skills/user/declauding/scripts/declaude_lint.py")
VERSIONS = {"original": "original.md", "oskar-directed-rewrite": "oskar-directed-rewrite.md",
            "fresh-writer": "post-draft/draft.md"}
# Narration a reader of the final state does not need: the tells above plus first-person process verbs.
PROCESS = re.compile(r"\b(I|we) (built|ran|tried|wrote|started|chose|tuned|switched|fixed|added|measured|found)\b")


def body(text: str) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)|\[figure:[^\]]*\]", "", text)
    return re.sub(r"^Written by .*$", "", text, flags=re.MULTILINE)


def lint_hits(path: Path) -> int | None:
    if not LINT.exists():
        return None
    r = subprocess.run(["python3", str(LINT), "--statement-headers", "--skip-quoted", str(path)],
                       capture_output=True, text=True, check=False)
    m = re.search(r"^(\d+) candidates?", r.stdout, flags=re.MULTILINE)
    return int(m.group(1)) if m else 0


def measure(path: Path) -> dict:
    text = body(path.read_text())
    words = len(re.findall(r"\b\w[\w'.-]*\b", text))
    return {
        "words": words,
        "numbers": len(re.findall(r"\d+(?:[.,]\d+)?", re.sub(r"\(http[^)]*\)", "", text))),
        "headers": len(re.findall(r"^##\s", text, flags=re.MULTILINE)),
        "history_tells": len(HISTORY_TELLS.findall(text)),
        "process_narration": len(PROCESS.findall(text)),
        "lint_hits": lint_hits(path),
    }


def main() -> int:
    rows = {}
    for case in sorted((HERE / "cases").iterdir()):
        for version, rel in VERSIONS.items():
            f = case / rel
            if f.exists():
                rows[f"{case.name}/{version}"] = measure(f)
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / "metrics.json").write_text(json.dumps(rows, indent=1) + "\n")
    cols = ["words", "numbers", "headers", "history_tells", "process_narration", "lint_hits"]
    print("| version | " + " | ".join(cols) + " |")
    print("|---|" + "---:|" * len(cols))
    for name, m in rows.items():
        print(f"| {name} | " + " | ".join(str(m[c]) for c in cols) + " |")
    return 0


if __name__ == "__main__":
    sys.exit(main())
