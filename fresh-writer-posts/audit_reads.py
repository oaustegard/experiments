#!/usr/bin/env python3
"""List every tool call a writer subagent made, and flag any outside the files its prompt declared.

    audit_reads.py SUBAGENT_JSONL [...]     one line per call; exit 1 if any call fell outside INPUT/OUTPUT

The writer runs as claude-workspace's `writer` agent, and guard_writer_agent.py denies such calls live. This
reads the subagent transcripts afterwards, so the test reports what the writers attempted as well as what they got.
"""

from __future__ import annotations

import json
import os
import re
import sys


def calls(path: str):
    prompt, out = "", []
    results = {}
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()
    for line in lines:
        rec = json.loads(line)
        content = (rec.get("message") or {}).get("content")
        if rec.get("type") == "user" and not prompt and isinstance(content, str):
            prompt = content
        for b in content if isinstance(content, list) else []:
            if b.get("type") == "text" and rec.get("type") == "user" and not prompt:
                prompt = b.get("text", "")
            if b.get("type") == "tool_use":
                out.append((b["id"], b["name"], b["input"].get("file_path") or json.dumps(b["input"])[:100]))
            if b.get("type") == "tool_result":
                results[b["tool_use_id"]] = bool(b.get("is_error"))
    return prompt, [(n, t, results.get(i)) for i, n, t in out]


def main() -> int:
    bad = 0
    for path in sys.argv[1:]:
        prompt, made = calls(path)
        inputs = {os.path.normpath(p) for p in re.findall(r"^INPUT:\s*(\S+)", prompt, re.MULTILINE)}
        outputs = {os.path.normpath(p) for p in re.findall(r"^OUTPUT:\s*(\S+)", prompt, re.MULTILINE)}
        print(os.path.basename(path))
        for name, target, err in made:
            p = os.path.normpath(target)
            ok = name == "SubagentHandback" or (name == "Read" and p in inputs | outputs) or (name in ("Write", "Edit") and p in outputs)
            bad += not ok
            print(f"  {'ok ' if ok else 'OUT'} {'denied' if err else 'ran   '} {name:5} {target}")
    print(f"{bad} call(s) outside the declared files")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
