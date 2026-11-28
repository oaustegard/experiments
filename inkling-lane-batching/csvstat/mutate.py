#!/usr/bin/env python3
"""Mutation test for csvstat: apply one seeded bug at a time, run swift test,
record whether the suite notices. Originals are restored in a finally block."""
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "Sources/csvstat"

MUTANTS = [
    ("M01", "CSVParser.swift", 'throw CSVError.unterminatedQuote', 'return rows',
     "unterminated quote no longer throws"),
    ("M02", "CSVParser.swift", 'c == "\\r\\n" || c == "\\r" || c == "\\n"', 'c == "\\n"',
     "CRLF and bare CR no longer end rows"),
    ("M03", "CSVParser.swift", 'if fieldStarted || !row.isEmpty {', 'if false {',
     "final row without trailing newline is dropped"),
    ("M04", "CSVParser.swift", 'field.append("\\"")\n', 'field.append("\'")\n',
     "doubled quote inside quoted field becomes apostrophe"),
    ("M05", "Stats.swift", 'median = (sorted[count / 2 - 1] + sorted[count / 2]) / 2.0', 'median = sorted[count / 2]',
     "even-count median uses upper middle value"),
    ("M06", "Stats.swift", 'let variance = sorted.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(count)',
     'let variance = sorted.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Double(count - 1)',
     "stdDev switched to sample (n-1) form"),
    ("M07", "Stats.swift", 'if !isNumeric[i] || vals.isEmpty { continue }', 'if vals.isEmpty { continue }',
     "reintroduces the mixed-column bug fixed earlier"),
    ("M08", "Stats.swift", 'row[i].trimmingCharacters(in: .whitespaces)', 'row[i]',
     "whitespace no longer trimmed before parsing"),
    ("M09", "Formatter.swift", 'String(format: "%.3f", s.mean)', 'String(format: "%.2f", s.mean)',
     "mean printed with 2 decimals"),
    ("M10", "Formatter.swift", 'return rightAligned ? spaces + cell : cell + spaces',
     'return rightAligned ? cell + spaces : spaces + cell',
     "alignment direction flipped"),
    ("M11", "Formatter.swift", 'return "No numeric columns found"', 'return ""',
     "empty-input message removed"),
]

RESULT_RE = re.compile(r"Executed (\d+) tests?, with (\d+) failures?")
FAIL_RE = re.compile(r"Test Case '-\[csvstatTests\.(\w+) (\w+)\]' failed")


def run_suite():
    proc = subprocess.run(["swift", "test"], cwd=ROOT, capture_output=True, text=True, timeout=900)
    out = proc.stdout + proc.stderr
    matches = RESULT_RE.findall(out)
    failed = sorted({f"{cls}.{name}" for cls, name in FAIL_RE.findall(out)})
    if matches:
        total, failures = (int(x) for x in matches[-1])
        status = "KILLED" if failures > 0 else "SURVIVED"
        if status == "SURVIVED" and proc.returncode != 0:
            status = "KILLED (crash)"   # a crashing test binary is a kill; the first version misread this as SURVIVED (M08)
        return status, total, failures, failed
    if proc.returncode != 0:
        err = next((l for l in out.splitlines() if "error:" in l), "build error")
        return "KILLED (build error)", 0, 0, [err.strip()[:120]]
    return "UNKNOWN", 0, 0, []


def main():
    originals = {p.name: p.read_text() for p in SRC.glob("*.swift")}
    results = []
    try:
        for mid, fname, old, new, desc in MUTANTS:
            text = originals[fname]
            count = text.count(old)
            if count != 1:
                results.append((mid, desc, f"SKIPPED (pattern found {count}x)", 0, 0, []))
                continue
            (SRC / fname).write_text(text.replace(old, new))
            try:
                status, total, failures, failed = run_suite()
            finally:
                (SRC / fname).write_text(text)
            results.append((mid, desc, status, total, failures, failed))
            print(f"{mid} {status:<22} {failures}/{total} failing  {desc}", flush=True)
    finally:
        for fname, text in originals.items():
            (SRC / fname).write_text(text)
    killed = sum(1 for r in results if r[2].startswith("KILLED"))
    print(f"\nMutation score: {killed}/{len(results)} killed")
    for mid, desc, status, total, failures, failed in results:
        if failed:
            print(f"{mid}: " + ", ".join(failed))


if __name__ == "__main__":
    main()
