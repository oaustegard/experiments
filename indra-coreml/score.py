#!/usr/bin/env python3
"""Score the sample with the benchmark's scorer (ocria-pack/run/grade.py), four systems on the same pages:
Apple Vision's two arms (ane-workloads' run on this sample), Indra on ONNX Runtime, Indra on Core ML.

  python3 score.py [--runs work/runs] [--pages work/sample250.txt] [--out results/opb.json]

Needs ane-workloads/work/venv-opb-grader (omni-parse-bench 1.8.0; ane-workloads/ocr_ane.py --grade makes it).
"""
import argparse, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXP = HERE.parent
VISION = EXP / "ane-workloads/results/20261127-1954-Apple-M5-Max/ocr"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=Path, default=HERE / "work/runs")
    ap.add_argument("--pages", type=Path, default=HERE / "work/sample250.txt")
    ap.add_argument("--out", type=Path, default=HERE / "results/opb.json")
    a = ap.parse_args()
    py = EXP / "ane-workloads/work/venv-opb-grader/bin/python"
    for name, src in (("vision-text", VISION / "text"), ("vision-docs", VISION / "docs")):
        link = a.runs / name
        if not link.exists():
            link.symlink_to(src)
    runs = ["vision-text", "vision-docs", "indra-ort", "indra-coreml", "indra-coreml-hybrid"]
    cmd = [str(py), str(EXP / "ocria-pack/run/grade.py"), "--ds", str(EXP / "ane-workloads/work/ocr/ds"),
           "--results", str(EXP / "ane-workloads/work/ocr/ds/results.parquet"), "--systems", "Indra OCR,Tesseract",
           "--pages", str(a.pages), "--out", str(a.out)]
    for r in runs:
        cmd += ["--run", str(a.runs / r)]
    a.out.parent.mkdir(parents=True, exist_ok=True)
    sys.exit(subprocess.run(cmd).returncode)


if __name__ == "__main__":
    main()
