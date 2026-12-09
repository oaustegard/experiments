"""Assemble the single-file Kaggle script: SOURCES dict (helper modules + sets.yaml) + encode_job.py.

    python3 make_job.py LIMIT > /tmp/job.py      # LIMIT 0 = full run
"""
import sys
from pathlib import Path

HERE = Path(__file__).parent
names = ["select_sets.py", "sbdata.py", "sets.yaml", "encode_worker.py"]
sources = {n: (HERE / n).read_text() for n in names}
job = (HERE / "encode_job.py").read_text().replace("__LIMIT__", sys.argv[1]).replace("__PART__", sys.argv[2] if len(sys.argv) > 2 else "")
print("SOURCES = " + repr(sources) + "\n\n" + job)
