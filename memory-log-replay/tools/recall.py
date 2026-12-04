#!/usr/bin/env python3
"""Read-only Muninn memory access for the replay arms: recall and memory_get.

    recall.py "query words" [-n 10] [--tags a,b]
    recall.py --get ID

Uses the remembering skill (the same Turso store the Muninn MCP tools read)
with access tracking switched off, so the eval does not inflate access_count,
which scripts/boot_sizing.py reads.
"""
import argparse
import sys

sys.path.insert(0, "/mnt/skills/user")
from remembering.scripts import memory as _m  # noqa: E402

_m._update_access_tracking = lambda ids: None
import remembering.scripts as r  # noqa: E402


def show(x, full: bool) -> None:
    d = x if isinstance(x, dict) else getattr(x, "__dict__", {}) or dict(x)
    mid = str(d.get("id", ""))
    tags = d.get("tags")
    summary = str(d.get("summary", ""))
    if not full and len(summary) > 1500:
        summary = summary[:1500] + f" …[+{len(summary) - 1500}; --get {mid[:8]}]"
    print(f"- [{mid[:8]}] {d.get('type')} {tags} ({str(d.get('created_at', ''))[:10]})\n    {summary}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("query", nargs="?")
    ap.add_argument("-n", type=int, default=10)
    ap.add_argument("--tags")
    ap.add_argument("--get")
    a = ap.parse_args()
    if a.get:
        show(r.memory_get(a.get), full=True)
        return 0
    if not a.query:
        ap.error("give a query or --get ID")
    res = r.recall(a.query, n=a.n, tags=a.tags.split(",") if a.tags else None)
    if not res:
        print("no memories matched")
        return 1
    for x in res:
        show(x, full=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
